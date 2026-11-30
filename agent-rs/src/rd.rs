use jpeg_encoder::{ColorType, Encoder};
use windows_sys::Win32::Foundation::HWND;
use windows_sys::Win32::Graphics::Gdi::{
    CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
    ReleaseDC, SelectObject, SetBrushOrgEx, SetStretchBltMode, StretchBlt, BITMAPINFO,
    BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HALFTONE, HBITMAP, HDC, SRCCOPY,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYEVENTF_KEYUP, MOUSEEVENTF_ABSOLUTE,
    MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP, MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP, MOUSEEVENTF_MOVE,
    MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP, MOUSEEVENTF_VIRTUALDESK, MOUSEEVENTF_WHEEL, MOUSEINPUT,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetDesktopWindow, GetSystemMetrics, ShowCursor, SM_CXSCREEN, SM_CXVIRTUALSCREEN, SM_CYSCREEN,
    SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN,
};

use crate::util::json_escape;

fn screen_metrics() -> (i32, i32, i32, i32) {
    unsafe {
        let mut sw = GetSystemMetrics(SM_CXVIRTUALSCREEN);
        let mut sh = GetSystemMetrics(SM_CYVIRTUALSCREEN);
        let mut ox = GetSystemMetrics(SM_XVIRTUALSCREEN);
        let mut oy = GetSystemMetrics(SM_YVIRTUALSCREEN);
        if sw <= 0 || sh <= 0 {
            sw = GetSystemMetrics(SM_CXSCREEN);
            sh = GetSystemMetrics(SM_CYSCREEN);
            ox = 0;
            oy = 0;
        }
        (sw, sh, ox, oy)
    }
}

fn bgra_to_rgb(bgra: &[u8], w: i32, h: i32) -> Vec<u8> {
    let w = w as usize;
    let h = h as usize;
    let mut rgb = vec![0u8; w * h * 3];
    for y in 0..h {
        for x in 0..w {
            let i = (y * w + x) * 4;
            let o = (y * w + x) * 3;
            if i + 2 < bgra.len() {
                rgb[o] = bgra[i + 2];
                rgb[o + 1] = bgra[i + 1];
                rgb[o + 2] = bgra[i];
            }
        }
    }
    rgb
}

fn encode_jpeg(rgb: &[u8], w: u16, h: u16, q: u8) -> Vec<u8> {
    let mut out = Vec::new();
    if Encoder::new(&mut out, q).encode(rgb, w, h, ColorType::Rgb).is_ok() {
        out
    } else {
        Vec::new()
    }
}

fn grab_bgra(w: i32, h: i32, sw: i32, sh: i32, ox: i32, oy: i32) -> Option<Vec<u8>> {
    unsafe {
        let desk: HWND = GetDesktopWindow();
        let screen: HDC = GetDC(desk);
        if screen.is_null() {
            return None;
        }
        let mem = CreateCompatibleDC(screen);
        let bmp: HBITMAP = CreateCompatibleBitmap(screen, w, h);
        let old = SelectObject(mem, bmp);
        SetStretchBltMode(mem, HALFTONE);
        SetBrushOrgEx(mem, 0, 0, std::ptr::null_mut());
        while ShowCursor(0) >= 0 {}
        StretchBlt(mem, 0, 0, w, h, screen, ox, oy, sw, sh, SRCCOPY);
        while ShowCursor(1) < 0 {}
        SelectObject(mem, old);
        let mut info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB,
                biSizeImage: 0,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [std::mem::zeroed()],
        };
        let mut bgra = vec![0u8; (w * h * 4) as usize];
        let ok = GetDIBits(
            mem,
            bmp,
            0,
            h as u32,
            bgra.as_mut_ptr() as *mut _,
            &mut info,
            DIB_RGB_COLORS,
        );
        DeleteDC(mem);
        DeleteObject(bmp);
        ReleaseDC(desk, screen);
        if ok == 0 {
            None
        } else {
            Some(bgra)
        }
    }
}

pub fn capture_jpeg(quality_level: i32) -> Option<(Vec<u8>, i32, i32, i32, i32)> {
    let (sw, sh, ox, oy) = screen_metrics();
    let max_w = if quality_level >= 2 { 1920 } else { 1600 };
    let q = if quality_level >= 2 { 70u8 } else { 58u8 };
    let mut w = sw;
    let mut h = sh;
    if w > max_w {
        h = ((sh as i64 * max_w as i64) / sw as i64) as i32;
        w = max_w;
    }
    if w < 8 || h < 8 {
        return None;
    }
    let bgra = grab_bgra(w, h, sw, sh, ox, oy)?;
    let rgb = bgra_to_rgb(&bgra, w, h);
    let jpeg = encode_jpeg(&rgb, w as u16, h as u16, q);
    if jpeg.len() > 32 {
        Some((jpeg, w, h, sw, sh))
    } else {
        None
    }
}

fn b64(data: &[u8]) -> String {
    const T: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    let mut i = 0;
    while i + 2 < data.len() {
        let n = ((data[i] as u32) << 16) | ((data[i + 1] as u32) << 8) | data[i + 2] as u32;
        out.push(T[((n >> 18) & 63) as usize] as char);
        out.push(T[((n >> 12) & 63) as usize] as char);
        out.push(T[((n >> 6) & 63) as usize] as char);
        out.push(T[(n & 63) as usize] as char);
        i += 3;
    }
    if i < data.len() {
        let mut n = (data[i] as u32) << 16;
        if i + 1 < data.len() {
            n |= (data[i + 1] as u32) << 8;
        }
        out.push(T[((n >> 18) & 63) as usize] as char);
        out.push(T[((n >> 12) & 63) as usize] as char);
        out.push(if i + 1 < data.len() { T[((n >> 6) & 63) as usize] as char } else { '=' });
        out.push('=');
    }
    out
}

pub fn frame_json(max_output: usize) -> String {
    let Some((jpeg, w, h, sw, sh)) = capture_jpeg(1) else {
        return "{\"ok\":0,\"op\":\"rd.frame\",\"error\":\"capture\"}".into();
    };
    let img = b64(&jpeg);
    let out = format!(
        "{{\"ok\":1,\"op\":\"rd.frame\",\"w\":{w},\"h\":{h},\"sw\":{sw},\"sh\":{sh},\"img\":\"{img}\"}}"
    );
    if out.len() > max_output {
        "{\"ok\":0,\"op\":\"rd.frame\",\"error\":\"too_large\"}".into()
    } else {
        out
    }
}

fn mouse_abs(x: i32, y: i32, extra: u32) {
    let (sw, sh, _, _) = screen_metrics();
    let sw = sw.max(1);
    let sh = sh.max(1);
    let x = x.clamp(0, sw - 1);
    let y = y.clamp(0, sh - 1);
    let dx = (x as i64 * 65535) / (if sw - 1 > 0 { sw - 1 } else { 1 }) as i64;
    let dy = (y as i64 * 65535) / (if sh - 1 > 0 { sh - 1 } else { 1 }) as i64;
    unsafe {
        let mut inp = INPUT {
            r#type: INPUT_MOUSE,
            Anonymous: INPUT_0 {
                mi: MOUSEINPUT {
                    dx: dx as i32,
                    dy: dy as i32,
                    mouseData: 0,
                    dwFlags: MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK | extra,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };
        SendInput(1, &mut inp, std::mem::size_of::<INPUT>() as i32);
    }
}

fn btn_down(b: i32) -> u32 {
    match b {
        2 => MOUSEEVENTF_RIGHTDOWN,
        3 => MOUSEEVENTF_MIDDLEDOWN,
        _ => MOUSEEVENTF_LEFTDOWN,
    }
}

fn btn_up(b: i32) -> u32 {
    match b {
        2 => MOUSEEVENTF_RIGHTUP,
        3 => MOUSEEVENTF_MIDDLEUP,
        _ => MOUSEEVENTF_LEFTUP,
    }
}

pub fn click(x: i32, y: i32, button: i32) -> String {
    mouse_abs(x, y, 0);
    mouse_abs(x, y, btn_down(button));
    crate::sleep_ms(12);
    mouse_abs(x, y, btn_up(button));
    "{\"ok\":1,\"op\":\"rd.click\"}".into()
}

pub fn key(vk: i32, down: bool) -> String {
    if !(1..=254).contains(&vk) {
        return "{\"ok\":0,\"op\":\"rd.key\",\"error\":\"vk\"}".into();
    }
    unsafe {
        let mut inp = INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk as u16,
                    wScan: 0,
                    dwFlags: if down { 0 } else { KEYEVENTF_KEYUP },
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };
        SendInput(1, &mut inp, std::mem::size_of::<INPUT>() as i32);
    }
    "{\"ok\":1,\"op\":\"rd.key\"}".into()
}

pub fn apply_input(packed: &str) {
    for ev in packed.split(';').filter(|s| !s.is_empty()) {
        let kind = ev.as_bytes()[0] as char;
        let mut parts = [0i32; 6];
        let mut n = 0;
        for (i, piece) in ev.split(',').enumerate() {
            if i == 0 {
                continue;
            }
            if n >= 6 {
                break;
            }
            parts[n] = piece.parse().unwrap_or(0);
            n += 1;
        }
        match kind {
            'm' if n >= 2 => mouse_abs(parts[0], parts[1], 0),
            'c' if n >= 2 => {
                let b = if n >= 3 { parts[2] } else { 1 };
                let d = if n >= 4 { parts[3] } else { 2 };
                mouse_abs(parts[0], parts[1], 0);
                if d == 1 {
                    mouse_abs(parts[0], parts[1], btn_down(b));
                } else if d == 0 {
                    mouse_abs(parts[0], parts[1], btn_up(b));
                } else {
                    mouse_abs(parts[0], parts[1], btn_down(b));
                    crate::sleep_ms(10);
                    mouse_abs(parts[0], parts[1], btn_up(b));
                }
            }
            'k' if n >= 1 => {
                let down = n < 2 || parts[1] != 0;
                let _ = key(parts[0], down);
            }
            'w' if n >= 1 => unsafe {
                let mut inp = INPUT {
                    r#type: INPUT_MOUSE,
                    Anonymous: INPUT_0 {
                        mi: MOUSEINPUT {
                            dx: 0,
                            dy: 0,
                            mouseData: parts[0] as u32,
                            dwFlags: MOUSEEVENTF_WHEEL,
                            time: 0,
                            dwExtraInfo: 0,
                        },
                    },
                };
                SendInput(1, &mut inp, std::mem::size_of::<INPUT>() as i32);
            },
            _ => {}
        }
    }
}

#[allow(dead_code)]
pub fn _json_escape_unused() {
    let _ = json_escape;
}
