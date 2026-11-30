use std::sync::atomic::{AtomicBool, Ordering};

use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};
use windows_sys::Win32::System::Memory::{
    VirtualProtect, PAGE_EXECUTE_READ, PAGE_EXECUTE_READWRITE,
};

type NtProtect = unsafe extern "system" fn(
    *mut core::ffi::c_void,
    *mut *mut core::ffi::c_void,
    *mut usize,
    u32,
    *mut u32,
) -> i32;

fn xor_dec(enc: &[u8], k: u8) -> Vec<u8> {
    enc.iter()
        .enumerate()
        .map(|(i, x)| x ^ k.wrapping_add((i as u8).wrapping_mul(13)))
        .collect()
}

fn nt_protect(p: *mut u8, n: usize, prot: u32, old: &mut u32) -> bool {
    unsafe {
        let k = 0x5Au8;
        // ntdll.dll
        let dll = xor_dec(&[52, 19, 16, 237, 226, 181, 204, 217, 174], k);
        let h = GetModuleHandleW(crate::util::wide(&String::from_utf8_lossy(&dll)).as_ptr());
        if h.is_null() {
            return VirtualProtect(p as *const _, n, prot, old) != 0;
        }
        // NtProtectVirtualMemory
        let api = xor_dec(
            &[20, 19, 36, 243, 225, 239, 205, 214, 182, 153, 181, 155, 130, 118, 113, 113, 103, 82, 41, 62, 44, 18],
            k,
        );
        let mut api_z = api;
        api_z.push(0);
        let fp = GetProcAddress(h, api_z.as_ptr());
        let Some(fp) = fp else {
            return VirtualProtect(p as *const _, n, prot, old) != 0;
        };
        let nt: NtProtect = core::mem::transmute(fp);
        let mut base = p as *mut core::ffi::c_void;
        let mut sz = n;
        let proc = -1isize as *mut core::ffi::c_void;
        nt(proc, &mut base, &mut sz, prot, old) >= 0
    }
}

use crate::cfg::{OEP_MAGIC, POLL_MS, RUNTIME_MORPH};

#[repr(C, packed)]
struct OepCookie {
    magic: u32,
    oep_rva: u32,
    enc_len: u32,
    xor_key: u8,
    xor_add: u8,
    flags: u16,
    preferred_base: u64,
    live_base: u64,
    reloc_rva: u32,
    reloc_size: u32,
    done: u32,
    text_rva: u32,
    mix: u32,
    reserved: u32,
    pad: u64,
}

const _: () = assert!(std::mem::size_of::<OepCookie>() == 64);

fn self_image() -> *mut u8 {
    unsafe { GetModuleHandleW(std::ptr::null()) as *mut u8 }
}

fn pe64_ok(base: *mut u8) -> bool {
    if base.is_null() {
        return false;
    }
    unsafe {
        if *base != b'M' || *base.add(1) != b'Z' {
            return false;
        }
        let lfanew = *(base.add(0x3C) as *const i32);
        if lfanew < 0x40 {
            return false;
        }
        let nt = base.add(lfanew as usize);
        *(nt as *const u32) == 0x0000_4550 && *(nt.add(24) as *const u16) == 0x20B
    }
}

fn find_cookie(base: *mut u8) -> *mut OepCookie {
    if !pe64_ok(base) {
        return std::ptr::null_mut();
    }
    unsafe {
        let lfanew = *(base.add(0x3C) as *const u32) as usize;
        let nt = base.add(lfanew);
        let img = *(nt.add(24 + 56) as *const u32) as usize;
        let nsec = *(nt.add(6) as *const u16) as usize;
        let opt_sz = *(nt.add(20) as *const u16) as usize;
        let sec0 = nt.add(24 + opt_sz);
        for i in 0..nsec {
            let s = sec0.add(i * 40);
            let va = *(s.add(12) as *const u32) as usize;
            let vs = {
                let v = *(s.add(8) as *const u32);
                if v == 0 { *(s.add(16) as *const u32) } else { v }
            } as usize;
            if vs < 64 || va + 64 > img {
                continue;
            }
            let lim = vs.min(0x10000);
            let mut off = 0;
            while off + 64 <= lim {
                let ck = base.add(va + off) as *mut OepCookie;
                if std::ptr::read_unaligned(std::ptr::addr_of!((*ck).magic)) == OEP_MAGIC {
                    return ck;
                }
                off += 8;
            }
        }
    }
    std::ptr::null_mut()
}

fn oep_decrypt(p: &mut [u8], key: u8, add: u8, kind: u16) {
    let mut k = key;
    let mut a = add;
    if a == 0 {
        a = 1;
    }
    let kind = kind & 3;
    for (i, b) in p.iter_mut().enumerate() {
        match kind {
            2 => {
                *b = ((*b ^ k) as u16 + a as u16) as u8;
                k = k.wrapping_add(a);
            }
            1 => {
                *b ^= k;
                k = (k ^ a).wrapping_add(1);
            }
            3 => {
                *b ^= k;
                k = k.wrapping_add(a) ^ (i as u8);
            }
            _ => {
                *b ^= k;
                k = k.wrapping_add(a);
            }
        }
    }
}

pub fn oep_unlock() {
    static DONE: AtomicBool = AtomicBool::new(false);
    if DONE.swap(true, Ordering::SeqCst) {
        return;
    }
    let base = self_image();
    let ck = find_cookie(base);
    if ck.is_null() {
        return;
    }
    unsafe {
        let done = std::ptr::read_unaligned(std::ptr::addr_of!((*ck).done));
        let enc_len = std::ptr::read_unaligned(std::ptr::addr_of!((*ck).enc_len));
        let oep_rva = std::ptr::read_unaligned(std::ptr::addr_of!((*ck).oep_rva));
        if done != 0 || enc_len < 16 || enc_len > 256 || oep_rva == 0 {
            return;
        }
        let lfanew = *(base.add(0x3C) as *const u32) as usize;
        let img = *(base.add(lfanew + 24 + 56) as *const u32) as usize;
        let n = enc_len as usize;
        let rva = oep_rva as usize;
        if rva + n > img {
            return;
        }
        std::ptr::write_unaligned(std::ptr::addr_of_mut!((*ck).done), 1);
        let p = base.add(rva);
        let mut old = 0u32;
        if !nt_protect(p, n, PAGE_EXECUTE_READWRITE, &mut old) {
            return;
        }
        let xor_key = std::ptr::read_unaligned(std::ptr::addr_of!((*ck).xor_key));
        let xor_add = std::ptr::read_unaligned(std::ptr::addr_of!((*ck).xor_add));
        let flags = std::ptr::read_unaligned(std::ptr::addr_of!((*ck).flags));
        oep_decrypt(std::slice::from_raw_parts_mut(p, n), xor_key, xor_add, flags);
        let mut ign = 0u32;
        let _ = nt_protect(p, n, PAGE_EXECUTE_READ, &mut ign);
        std::ptr::write_unaligned(std::ptr::addr_of_mut!((*ck).xor_key), 0);
        std::ptr::write_unaligned(std::ptr::addr_of_mut!((*ck).xor_add), 0);
        std::ptr::write_unaligned(std::ptr::addr_of_mut!((*ck).enc_len), 0);
        std::ptr::write_unaligned(std::ptr::addr_of_mut!((*ck).magic), 0);
    }
}

include!(concat!(env!("OUT_DIR"), "/asm_morph.rs"));
include!(concat!(env!("OUT_DIR"), "/morph_junk.rs"));
include!(concat!(env!("OUT_DIR"), "/cff.rs"));

pub fn runtime_tick(poll_ms: &mut u32) {
    cff_enter();
    if !RUNTIME_MORPH {
        let _ = junk_mix(crate::cfg::MORPH_SEED32);
        return;
    }
    let tick = unsafe { windows_sys::Win32::System::SystemInformation::GetTickCount() };
    let mix = tick
        .wrapping_mul(1664525)
        .wrapping_add(1013904223)
        ^ crate::cfg::MORPH_SEED32;
    let span = 400 + (mix % 401);
    let base = if POLL_MS == 0 { 2000 } else { POLL_MS };
    let mut next = base + (mix % (span + 1));
    if next < 400 {
        next = 400;
    }
    if next > 4000 {
        next = 4000;
    }
    *poll_ms = next;
    let spun = asm_step(mix ^ tick);
    let _ = junk_mix(spun);
}

unsafe extern "system" fn tls_callback(_dll: *mut core::ffi::c_void, reason: u32, _res: *mut core::ffi::c_void) {
    if reason == 1 {
        oep_unlock();
    }
}

#[used]
#[link_section = ".CRT$XLB"]
static TLS_CB: unsafe extern "system" fn(*mut core::ffi::c_void, u32, *mut core::ffi::c_void) = tls_callback;
