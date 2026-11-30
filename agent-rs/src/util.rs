use std::ffi::{OsStr, OsString};
use std::os::windows::ffi::{OsStrExt, OsStringExt};

use windows_sys::Win32::Foundation::MAX_PATH;
use windows_sys::Win32::Storage::FileSystem::GetVolumeInformationA;
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegOpenKeyExA, RegQueryValueExA, HKEY, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY,
    REG_SZ,
};
use windows_sys::Win32::System::Environment::{GetCurrentDirectoryW, SetCurrentDirectoryW};
use windows_sys::Win32::System::WindowsProgramming::{GetComputerNameW, GetUserNameW};

pub fn wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

pub fn wide_from_os(s: &OsStr) -> Vec<u16> {
    s.encode_wide().chain(std::iter::once(0)).collect()
}

pub fn from_wide(buf: &[u16]) -> String {
    let n = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    OsString::from_wide(&buf[..n]).to_string_lossy().into_owned()
}

pub fn url_encode_form(value: &str) -> String {
    let mut out = String::with_capacity(value.len() * 3);
    for &c in value.as_bytes() {
        match c {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(c as char);
            }
            b' ' => out.push('+'),
            _ => {
                out.push('%');
                out.push_str(&format!("{c:02X}"));
            }
        }
    }
    out
}

pub fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{08}' => out.push_str("\\b"),
            '\u{0c}' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

fn key_needle(key: &str) -> String {
    format!("\"{key}\":")
}

pub fn json_get_string(json: &str, key: &str) -> String {
    let needle = key_needle(key);
    let mut pos = 0usize;
    loop {
        let Some(found) = json[pos..].find(&needle) else {
            return String::new();
        };
        let abs = pos + found;
        if abs == 0 || matches!(json.as_bytes()[abs - 1], b'{' | b',' | b' ' | b'\n' | b'\r' | b'\t') {
            pos = abs + needle.len();
            break;
        }
        pos = abs + 1;
    }
    let bytes = json.as_bytes();
    while pos < bytes.len() && (bytes[pos] == b' ' || bytes[pos] == b'\t') {
        pos += 1;
    }
    if pos >= bytes.len() {
        return String::new();
    }
    if bytes[pos] == b'"' {
        pos += 1;
        let mut out = String::new();
        while pos < bytes.len() {
            let c = bytes[pos];
            pos += 1;
            if c == b'"' {
                break;
            }
            if c == b'\\' && pos < bytes.len() {
                let e = bytes[pos];
                pos += 1;
                out.push(match e {
                    b'"' => '"',
                    b'\\' => '\\',
                    b'/' => '/',
                    b'b' => '\u{08}',
                    b'f' => '\u{0c}',
                    b'n' => '\n',
                    b'r' => '\r',
                    b't' => '\t',
                    _ => e as char,
                });
            } else {
                out.push(c as char);
            }
        }
        return out;
    }
    let start = pos;
    while pos < bytes.len() && !matches!(bytes[pos], b',' | b'}' | b']') {
        pos += 1;
    }
    json[start..pos].trim().to_string()
}

pub fn json_get_int(json: &str, key: &str, fallback: i32) -> i32 {
    let raw = json_get_string(json, key);
    raw.parse().unwrap_or(fallback)
}

pub fn parse_http_url(url: &str) -> Option<(bool, String, u16, String)> {
    let https_p = crate::cfg::hid_https();
    let http_p = crate::cfg::hid_http();
    let (https, rest) = if let Some(r) = url.strip_prefix(https_p.as_str()) {
        (true, r)
    } else if let Some(r) = url.strip_prefix(http_p.as_str()) {
        (false, r)
    } else {
        return None;
    };
    let (authority, path) = match rest.find('/') {
        Some(i) => (&rest[..i], rest[i..].to_string()),
        None => (rest, "/".to_string()),
    };
    let path = if path.is_empty() { "/".into() } else { path };
    let (host, port) = if let Some(c) = authority.rfind(':') {
        let p = authority[c + 1..].parse().ok()?;
        (authority[..c].to_string(), p)
    } else {
        (authority.to_string(), if https { 443 } else { 80 })
    };
    if host.is_empty() {
        None
    } else {
        Some((https, host, port, path))
    }
}

pub fn current_directory_utf8() -> String {
    unsafe {
        let n = GetCurrentDirectoryW(0, std::ptr::null_mut());
        if n == 0 {
            return String::new();
        }
        let mut buf = vec![0u16; n as usize];
        let got = GetCurrentDirectoryW(n, buf.as_mut_ptr());
        if got == 0 {
            String::new()
        } else {
            from_wide(&buf[..got as usize])
        }
    }
}

pub fn set_current_directory_utf8(path: &str) -> bool {
    if path.is_empty() {
        return false;
    }
    let w = wide(path);
    unsafe { SetCurrentDirectoryW(w.as_ptr()) != 0 }
}

pub fn hostname() -> String {
    unsafe {
        let mut buf = [0u16; 64];
        let mut n = buf.len() as u32;
        if GetComputerNameW(buf.as_mut_ptr(), &mut n) == 0 {
            "host".into()
        } else {
            from_wide(&buf[..n as usize])
        }
    }
}

pub fn username() -> String {
    unsafe {
        let mut buf = [0u16; 256];
        let mut n = buf.len() as u32;
        if GetUserNameW(buf.as_mut_ptr(), &mut n) == 0 || n == 0 {
            "user".into()
        } else {
            let end = if n > 0 && buf[n as usize - 1] == 0 { n - 1 } else { n };
            from_wide(&buf[..end as usize])
        }
    }
}

pub fn os_label() -> String {
    "Windows".into()
}

pub fn machine_guid() -> String {
    unsafe {
        let mut hk: HKEY = std::ptr::null_mut();
        let sub = b"SOFTWARE\\Microsoft\\Cryptography\0";
        if RegOpenKeyExA(
            HKEY_LOCAL_MACHINE,
            sub.as_ptr(),
            0,
            KEY_READ | KEY_WOW64_64KEY,
            &mut hk,
        ) != 0
        {
            return String::new();
        }
        let mut buf = [0u8; 128];
        let mut sz = (buf.len() - 1) as u32;
        let mut ty = 0u32;
        let name = b"MachineGuid\0";
        let rc = RegQueryValueExA(hk, name.as_ptr(), std::ptr::null_mut(), &mut ty, buf.as_mut_ptr(), &mut sz);
        RegCloseKey(hk);
        if rc != 0 || ty != REG_SZ || sz == 0 {
            return String::new();
        }
        let n = if sz > 0 && buf[sz as usize - 1] == 0 { sz - 1 } else { sz };
        let mut guid = String::from_utf8_lossy(&buf[..n as usize]).into_owned();
        let host = hostname();
        let mut vol = 0u32;
        GetVolumeInformationA(
            b"C:\\\0".as_ptr(),
            std::ptr::null_mut(),
            0,
            &mut vol,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            0,
        );
        if !host.is_empty() {
            guid.push('-');
            for c in host.chars() {
                if c.is_ascii_alphanumeric() || c == '-' {
                    guid.push(c);
                }
            }
        }
        guid.push_str(&format!("-{vol:08X}"));
        if guid.len() > 64 {
            guid.truncate(64);
        }
        guid
    }
}

pub fn jerr(op: &str, e: &str) -> String {
    format!("{{\"ok\":0,\"op\":\"{op}\",\"error\":\"{e}\"}}")
}

#[allow(dead_code)]
pub fn max_path() -> u32 {
    MAX_PATH
}
