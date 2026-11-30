use crate::util::{current_directory_utf8, from_wide, json_escape, jerr, wide};

use windows_sys::Win32::Foundation::INVALID_HANDLE_VALUE;
use windows_sys::Win32::Storage::FileSystem::{
    FindClose, FindFirstFileW, FindNextFileW, GetLogicalDriveStringsW, WIN32_FIND_DATAW,
    FILE_ATTRIBUTE_DIRECTORY,
};

pub fn fs_list_json(path_utf8: &str, max_output: usize) -> String {
    if path_utf8.is_empty() || path_utf8 == "*" {
        return list_drives(max_output);
    }
    let mut dir = if path_utf8.is_empty() {
        current_directory_utf8()
    } else {
        path_utf8.to_string()
    };
    if dir.is_empty() {
        return jerr("fs.list", "no_cwd");
    }
    if dir.len() == 2 && dir.ends_with(':') {
        dir.push('\\');
    }
    let shown = dir.clone();
    let mut pattern = dir;
    if !pattern.ends_with('\\') && !pattern.ends_with('/') {
        pattern.push('\\');
    }
    pattern.push('*');
    let wp = wide(&pattern);
    unsafe {
        let mut fd: WIN32_FIND_DATAW = std::mem::zeroed();
        let h = FindFirstFileW(wp.as_ptr(), &mut fd);
        if h == INVALID_HANDLE_VALUE {
            return jerr("fs.list", "not_found");
        }
        let mut entries: Vec<(String, bool, u64)> = Vec::new();
        loop {
            let name = from_wide(&fd.cFileName);
            if name != "." && name != ".." {
                let is_dir = (fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0;
                let size = ((fd.nFileSizeHigh as u64) << 32) | fd.nFileSizeLow as u64;
                entries.push((name, is_dir, size));
                if entries.len() >= 500 {
                    break;
                }
            }
            if FindNextFileW(h, &mut fd) == 0 {
                break;
            }
        }
        FindClose(h);
        entries.sort_by(|a, b| match (a.1, b.1) {
            (true, false) => std::cmp::Ordering::Less,
            (false, true) => std::cmp::Ordering::Greater,
            _ => a.0.to_ascii_lowercase().cmp(&b.0.to_ascii_lowercase()),
        });
        let mut oss = format!(
            "{{\"ok\":1,\"op\":\"fs.list\",\"path\":\"{}\",\"entries\":[",
            json_escape(&shown)
        );
        let mut first = true;
        for (name, is_dir, size) in entries {
            let piece = format!(
                "{{\"n\":\"{}\",\"d\":{},\"s\":{size}}}",
                json_escape(&name),
                if is_dir { 1 } else { 0 }
            );
            if oss.len() + piece.len() + 2 > max_output {
                break;
            }
            if !first {
                oss.push(',');
            }
            first = false;
            oss.push_str(&piece);
        }
        oss.push_str("]}");
        oss
    }
}

fn list_drives(max_output: usize) -> String {
    unsafe {
        let mut buf = [0u16; 512];
        let n = GetLogicalDriveStringsW(511, buf.as_mut_ptr());
        let mut oss = String::from("{\"ok\":1,\"op\":\"fs.list\",\"path\":\"*\",\"entries\":[");
        let mut first = true;
        let mut used = 0u32;
        let mut i = 0usize;
        while used < n && buf[i] != 0 {
            let name = from_wide(&buf[i..]);
            if !first {
                oss.push(',');
            }
            first = false;
            oss.push_str(&format!("{{\"n\":\"{}\",\"d\":1,\"s\":0}}", json_escape(&name)));
            let step = name.encode_utf16().count() + 1;
            used += step as u32;
            i += step;
            if oss.len() > max_output.saturating_sub(32) {
                break;
            }
        }
        oss.push_str("]}");
        oss
    }
}
