#include "agent.h"

#include <cstdlib>
#include <cstring>
#include <d3d11.h>
#include <dxgi1_2.h>
#include <objidl.h>
#include <gdiplus.h>
#include <vector>

#pragma comment(lib, "gdiplus.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "gdi32.lib")
#ifndef MOUSEEVENTF_VIRTUALDESK
#define MOUSEEVENTF_VIRTUALDESK 0x4000
#endif

using Gdiplus::Bitmap;
using Gdiplus::EncoderParameter;
using Gdiplus::EncoderParameters;
using Gdiplus::GdiplusStartupInput;
using Gdiplus::Status;

static ULONG_PTR g_gdiplus = 0;
static bool g_gdiplus_ok = false;

static void rd_ensure_gdiplus() {
    if (g_gdiplus_ok || g_gdiplus) {
        return;
    }
    GdiplusStartupInput input;
    if (Gdiplus::GdiplusStartup(&g_gdiplus, &input, nullptr) == Gdiplus::Ok) {
        g_gdiplus_ok = true;
    }
}

static bool get_encoder_clsid(const WCHAR* mime, CLSID* clsid) {
    UINT num = 0;
    UINT size = 0;
    Gdiplus::GetImageEncodersSize(&num, &size);
    if (size == 0) {
        return false;
    }
    std::vector<char> buf(size);
    auto* info = reinterpret_cast<Gdiplus::ImageCodecInfo*>(buf.data());
    Gdiplus::GetImageEncoders(num, size, info);
    for (UINT i = 0; i < num; ++i) {
        if (wcscmp(info[i].MimeType, mime) == 0) {
            *clsid = info[i].Clsid;
            return true;
        }
    }
    return false;
}

static const char kB64[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

static std::string b64_encode(const unsigned char* data, size_t len) {
    std::string out;
    out.reserve(((len + 2) / 3) * 4);
    size_t i = 0;
    while (i + 2 < len) {
        unsigned n = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
        out.push_back(kB64[(n >> 18) & 63]);
        out.push_back(kB64[(n >> 12) & 63]);
        out.push_back(kB64[(n >> 6) & 63]);
        out.push_back(kB64[n & 63]);
        i += 3;
    }
    if (i < len) {
        unsigned n = data[i] << 16;
        if (i + 1 < len) {
            n |= data[i + 1] << 8;
        }
        out.push_back(kB64[(n >> 18) & 63]);
        out.push_back(kB64[(n >> 12) & 63]);
        out.push_back(i + 1 < len ? kB64[(n >> 6) & 63] : '=');
        out.push_back('=');
    }
    return out;
}

static std::string jpeg_bytes_from_hbitmap(HBITMAP hbmp, ULONG quality) {
    Bitmap src(hbmp, nullptr);
    CLSID clsid;
    const std::wstring jpeg_mime = OBFSW(L"image/jpeg");
    if (!get_encoder_clsid(jpeg_mime.c_str(), &clsid)) {
        return {};
    }
    EncoderParameters params;
    params.Count = 1;
    params.Parameter[0].Guid = Gdiplus::EncoderQuality;
    params.Parameter[0].Type = Gdiplus::EncoderParameterValueTypeLong;
    params.Parameter[0].NumberOfValues = 1;
    params.Parameter[0].Value = &quality;

    IStream* stream = nullptr;
    if (CreateStreamOnHGlobal(nullptr, TRUE, &stream) != S_OK || !stream) {
        return {};
    }
    if (src.Save(stream, &clsid, &params) != Gdiplus::Ok) {
        stream->Release();
        return {};
    }
    STATSTG stat = {};
    stream->Stat(&stat, STATFLAG_NONAME);
    ULONG size = static_cast<ULONG>(stat.cbSize.QuadPart);
    HGLOBAL hg = nullptr;
    if (GetHGlobalFromStream(stream, &hg) != S_OK || !hg) {
        stream->Release();
        return {};
    }
    auto* ptr = static_cast<unsigned char*>(GlobalLock(hg));
    std::string out;
    if (ptr && size) {
        out.assign(reinterpret_cast<char*>(ptr), size);
    }
    if (ptr) {
        GlobalUnlock(hg);
    }
    stream->Release();
    return out;
}

static std::string jpeg_from_bgra(const uint8_t* bgra, int src_w, int src_h, int stride, int dst_w, int dst_h, ULONG quality) {
    if (!bgra || src_w <= 0 || src_h <= 0) {
        return {};
    }
    Bitmap src(src_w, src_h, stride, PixelFormat32bppARGB, const_cast<BYTE*>(bgra));
    Bitmap* use = &src;
    Bitmap* scaled = nullptr;
    if (dst_w > 0 && dst_h > 0 && (dst_w != src_w || dst_h != src_h)) {
        scaled = new Bitmap(dst_w, dst_h, PixelFormat32bppARGB);
        Gdiplus::Graphics g(scaled);
        g.SetInterpolationMode(Gdiplus::InterpolationModeBilinear);
        g.DrawImage(&src, 0, 0, dst_w, dst_h);
        use = scaled;
    }
    CLSID clsid;
    std::string out;
    const std::wstring jpeg_mime2 = OBFSW(L"image/jpeg");
    if (get_encoder_clsid(jpeg_mime2.c_str(), &clsid)) {
        EncoderParameters params;
        params.Count = 1;
        params.Parameter[0].Guid = Gdiplus::EncoderQuality;
        params.Parameter[0].Type = Gdiplus::EncoderParameterValueTypeLong;
        params.Parameter[0].NumberOfValues = 1;
        params.Parameter[0].Value = &quality;
        IStream* stream = nullptr;
        if (CreateStreamOnHGlobal(nullptr, TRUE, &stream) == S_OK && stream) {
            if (use->Save(stream, &clsid, &params) == Gdiplus::Ok) {
                HGLOBAL hg = nullptr;
                if (GetHGlobalFromStream(stream, &hg) == S_OK && hg) {
                    STATSTG stat = {};
                    stream->Stat(&stat, STATFLAG_NONAME);
                    ULONG size = static_cast<ULONG>(stat.cbSize.QuadPart);
                    auto* ptr = static_cast<unsigned char*>(GlobalLock(hg));
                    if (ptr && size) {
                        out.assign(reinterpret_cast<char*>(ptr), size);
                    }
                    if (ptr) {
                        GlobalUnlock(hg);
                    }
                }
            }
            stream->Release();
        }
    }
    delete scaled;
    return out;
}

struct DxgiCap {
    ID3D11Device* dev = nullptr;
    ID3D11DeviceContext* ctx = nullptr;
    IDXGIOutputDuplication* dup = nullptr;
    int w = 0;
    int h = 0;
};

static DxgiCap g_dxgi;

static void dxgi_release() {
    if (g_dxgi.dup) {
        g_dxgi.dup->Release();
        g_dxgi.dup = nullptr;
    }
    if (g_dxgi.ctx) {
        g_dxgi.ctx->Release();
        g_dxgi.ctx = nullptr;
    }
    if (g_dxgi.dev) {
        g_dxgi.dev->Release();
        g_dxgi.dev = nullptr;
    }
    g_dxgi.w = 0;
    g_dxgi.h = 0;
}

static bool dxgi_init() {
    if (g_dxgi.dup) {
        return true;
    }
    D3D_FEATURE_LEVEL fl_out = D3D_FEATURE_LEVEL_11_0;
    const D3D_FEATURE_LEVEL fl[] = {
        D3D_FEATURE_LEVEL_11_0, D3D_FEATURE_LEVEL_10_1, D3D_FEATURE_LEVEL_10_0
    };
    HRESULT hr = D3D11CreateDevice(
        nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, 0,
        fl, 3, D3D11_SDK_VERSION, &g_dxgi.dev, &fl_out, &g_dxgi.ctx);
    if (FAILED(hr) || !g_dxgi.dev) {
        dxgi_release();
        return false;
    }
    IDXGIDevice* dxgi_dev = nullptr;
    hr = g_dxgi.dev->QueryInterface(__uuidof(IDXGIDevice), reinterpret_cast<void**>(&dxgi_dev));
    if (FAILED(hr) || !dxgi_dev) {
        dxgi_release();
        return false;
    }
    IDXGIAdapter* adapter = nullptr;
    hr = dxgi_dev->GetAdapter(&adapter);
    dxgi_dev->Release();
    if (FAILED(hr) || !adapter) {
        dxgi_release();
        return false;
    }
    IDXGIOutput* output = nullptr;
    hr = adapter->EnumOutputs(0, &output);
    adapter->Release();
    if (FAILED(hr) || !output) {
        dxgi_release();
        return false;
    }
    IDXGIOutput1* output1 = nullptr;
    hr = output->QueryInterface(__uuidof(IDXGIOutput1), reinterpret_cast<void**>(&output1));
    output->Release();
    if (FAILED(hr) || !output1) {
        dxgi_release();
        return false;
    }
    hr = output1->DuplicateOutput(g_dxgi.dev, &g_dxgi.dup);
    output1->Release();
    if (FAILED(hr) || !g_dxgi.dup) {
        dxgi_release();
        return false;
    }
    DXGI_OUTDUPL_DESC desc = {};
    g_dxgi.dup->GetDesc(&desc);
    g_dxgi.w = static_cast<int>(desc.ModeDesc.Width);
    g_dxgi.h = static_cast<int>(desc.ModeDesc.Height);
    return g_dxgi.w > 0 && g_dxgi.h > 0;
}

static bool dxgi_grab_bgra(std::vector<uint8_t>& bgra, int& w, int& h) {
    if (!dxgi_init() || !g_dxgi.dup) {
        return false;
    }
    DXGI_OUTDUPL_FRAME_INFO fi = {};
    IDXGIResource* res = nullptr;
    HRESULT hr = g_dxgi.dup->AcquireNextFrame(30, &fi, &res);
    if (hr == DXGI_ERROR_WAIT_TIMEOUT) {
        return false;
    }
    if (hr == DXGI_ERROR_ACCESS_LOST || hr == DXGI_ERROR_INVALID_CALL) {
        dxgi_release();
        if (res) {
            res->Release();
        }
        return false;
    }
    if (FAILED(hr) || !res) {
        return false;
    }
    ID3D11Texture2D* tex = nullptr;
    hr = res->QueryInterface(__uuidof(ID3D11Texture2D), reinterpret_cast<void**>(&tex));
    res->Release();
    if (FAILED(hr) || !tex) {
        g_dxgi.dup->ReleaseFrame();
        return false;
    }
    D3D11_TEXTURE2D_DESC desc = {};
    tex->GetDesc(&desc);
    desc.Usage = D3D11_USAGE_STAGING;
    desc.BindFlags = 0;
    desc.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
    desc.MiscFlags = 0;
    ID3D11Texture2D* staging = nullptr;
    hr = g_dxgi.dev->CreateTexture2D(&desc, nullptr, &staging);
    if (FAILED(hr) || !staging) {
        tex->Release();
        g_dxgi.dup->ReleaseFrame();
        return false;
    }
    g_dxgi.ctx->CopyResource(staging, tex);
    tex->Release();
    D3D11_MAPPED_SUBRESOURCE mapped = {};
    hr = g_dxgi.ctx->Map(staging, 0, D3D11_MAP_READ, 0, &mapped);
    if (FAILED(hr)) {
        staging->Release();
        g_dxgi.dup->ReleaseFrame();
        return false;
    }
    w = static_cast<int>(desc.Width);
    h = static_cast<int>(desc.Height);
    bgra.resize(static_cast<size_t>(w) * static_cast<size_t>(h) * 4);
    auto* src = static_cast<const uint8_t*>(mapped.pData);
    for (int y = 0; y < h; ++y) {
        memcpy(bgra.data() + static_cast<size_t>(y) * w * 4, src + static_cast<size_t>(y) * mapped.RowPitch, static_cast<size_t>(w) * 4);
    }
    g_dxgi.ctx->Unmap(staging, 0);
    staging->Release();
    g_dxgi.dup->ReleaseFrame();
    g_dxgi.w = w;
    g_dxgi.h = h;
    return true;
}

static void screen_metrics(int& sw, int& sh, int& ox, int& oy) {
    sw = GetSystemMetrics(SM_CXVIRTUALSCREEN);
    sh = GetSystemMetrics(SM_CYVIRTUALSCREEN);
    ox = GetSystemMetrics(SM_XVIRTUALSCREEN);
    oy = GetSystemMetrics(SM_YVIRTUALSCREEN);
    if (sw <= 0 || sh <= 0) {
        sw = GetSystemMetrics(SM_CXSCREEN);
        sh = GetSystemMetrics(SM_CYSCREEN);
        ox = 0;
        oy = 0;
    }
}

static bool gdi_grab_jpeg(int quality_level, std::string& jpeg, int& w, int& h, int& sw, int& sh) {
    int ox = 0;
    int oy = 0;
    screen_metrics(sw, sh, ox, oy);
    const int maxW = quality_level >= 2 ? 1920 : 1600;
    ULONG q = quality_level >= 2 ? 70UL : 58UL;
    w = sw;
    h = sh;
    if (w > maxW) {
        h = static_cast<int>((static_cast<long long>(sh) * maxW) / sw);
        w = maxW;
    }
    HWND desk = GetDesktopWindow();
    HDC screen = GetDC(desk);
    if (!screen) {
        return false;
    }
    HDC mem = CreateCompatibleDC(screen);
    HBITMAP bmp = CreateCompatibleBitmap(screen, w, h);
    HGDIOBJ old = SelectObject(mem, bmp);
    SetStretchBltMode(mem, HALFTONE);
    SetBrushOrgEx(mem, 0, 0, nullptr);
    while (ShowCursor(FALSE) >= 0) {}
    StretchBlt(mem, 0, 0, w, h, screen, ox, oy, sw, sh, SRCCOPY);
    while (ShowCursor(TRUE) < 0) {}
    SelectObject(mem, old);
    DeleteDC(mem);
    ReleaseDC(desk, screen);
    jpeg = jpeg_bytes_from_hbitmap(bmp, q);
    DeleteObject(bmp);
    return jpeg.size() > 32;
}

bool rd_capture_jpeg(int quality_level, std::string& jpeg, int& w, int& h, int& sw, int& sh) {
    jpeg.clear();
    rd_ensure_gdiplus();
    if (!g_gdiplus_ok) {
        return false;
    }

    std::vector<uint8_t> bgra;
    int cw = 0;
    int ch = 0;
    if (dxgi_grab_bgra(bgra, cw, ch) && cw > 0 && ch > 0) {
        sw = cw;
        sh = ch;
        const int maxW = quality_level >= 2 ? 1920 : 1600;
        w = cw;
        h = ch;
        ULONG q = quality_level >= 2 ? 72UL : 60UL;
        if (w > maxW) {
            h = static_cast<int>((static_cast<long long>(ch) * maxW) / cw);
            w = maxW;
        }
        jpeg = jpeg_from_bgra(bgra.data(), cw, ch, cw * 4, w, h, q);
        return jpeg.size() > 32;
    }

    return gdi_grab_jpeg(quality_level, jpeg, w, h, sw, sh);
}

std::string rd_frame_json(size_t max_output) {
    std::string jpeg;
    int w = 0, h = 0, sw = 0, sh = 0;
    if (!rd_capture_jpeg(1, jpeg, w, h, sw, sh)) {
        return OBFS("{\"ok\":0,\"op\":\"rd.frame\",\"error\":\"capture\"}");
    }
    std::string b64 = b64_encode(reinterpret_cast<const unsigned char*>(jpeg.data()), jpeg.size());
    StrOut oss;
    oss << OBFS("{\"ok\":1,\"op\":\"rd.frame\",\"w\":") << w << OBFS(",\"h\":") << h
        << OBFS(",\"sw\":") << sw << OBFS(",\"sh\":") << sh
        << OBFS(",\"img\":\"") << b64 << "\"}";
    std::string out = oss.str();
    if (out.size() > max_output) {
        return OBFS("{\"ok\":0,\"op\":\"rd.frame\",\"error\":\"too_large\"}");
    }
    return out;
}

static void rd_mouse_abs(int x, int y, DWORD extra) {
    int sw = 0, sh = 0, ox = 0, oy = 0;
    screen_metrics(sw, sh, ox, oy);
    if (sw < 1) sw = 1;
    if (sh < 1) sh = 1;
    if (x < 0) x = 0;
    if (y < 0) y = 0;
    if (x >= sw) x = sw - 1;
    if (y >= sh) y = sh - 1;
    INPUT in = {};
    in.type = INPUT_MOUSE;
    in.mi.dx = static_cast<LONG>((x * 65535LL) / (sw - 1 > 0 ? sw - 1 : 1));
    in.mi.dy = static_cast<LONG>((y * 65535LL) / (sh - 1 > 0 ? sh - 1 : 1));
    in.mi.dwFlags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK | extra;
    SendInput(1, &in, sizeof(INPUT));
}

static DWORD btn_down(int b) {
    if (b == 2) return MOUSEEVENTF_RIGHTDOWN;
    if (b == 3) return MOUSEEVENTF_MIDDLEDOWN;
    return MOUSEEVENTF_LEFTDOWN;
}

static DWORD btn_up(int b) {
    if (b == 2) return MOUSEEVENTF_RIGHTUP;
    if (b == 3) return MOUSEEVENTF_MIDDLEUP;
    return MOUSEEVENTF_LEFTUP;
}

std::string rd_click(int x, int y, int button) {
    rd_mouse_abs(x, y, 0);
    rd_mouse_abs(x, y, btn_down(button));
    sys_sleep_ms(12);
    rd_mouse_abs(x, y, btn_up(button));
    return OBFS("{\"ok\":1,\"op\":\"rd.click\"}");
}

std::string rd_key(int vk, bool down) {
    if (vk <= 0 || vk > 254) {
        return OBFS("{\"ok\":0,\"op\":\"rd.key\",\"error\":\"vk\"}");
    }
    INPUT in = {};
    in.type = INPUT_KEYBOARD;
    in.ki.wVk = static_cast<WORD>(vk);
    in.ki.dwFlags = down ? 0 : KEYEVENTF_KEYUP;
    SendInput(1, &in, sizeof(INPUT));
    return OBFS("{\"ok\":1,\"op\":\"rd.key\"}");
}

void rd_apply_input(const std::string& packed) {
    if (packed.empty()) {
        return;
    }
    size_t start = 0;
    while (start < packed.size()) {
        size_t end = packed.find(';', start);
        if (end == std::string::npos) {
            end = packed.size();
        }
        std::string ev = packed.substr(start, end - start);
        start = end + 1;
        if (ev.empty()) {
            continue;
        }
        int parts[6] = {};
        char kind = ev[0];
        int n = 0;
        size_t p = 0;
        while (p < ev.size() && n < 6) {
            if (ev[p] == ',') {
                ++p;
                parts[n++] = atoi(ev.c_str() + static_cast<int>(p));
                while (p < ev.size() && ev[p] != ',') {
                    ++p;
                }
            } else {
                ++p;
            }
        }
        if (kind == 'm' && n >= 2) {
            rd_mouse_abs(parts[0], parts[1], 0);
        } else if (kind == 'c' && n >= 2) {
            int b = n >= 3 ? parts[2] : 1;
            int d = n >= 4 ? parts[3] : 2;
            rd_mouse_abs(parts[0], parts[1], 0);
            if (d == 1) {
                rd_mouse_abs(parts[0], parts[1], btn_down(b));
            } else if (d == 0) {
                rd_mouse_abs(parts[0], parts[1], btn_up(b));
            } else {
                rd_mouse_abs(parts[0], parts[1], btn_down(b));
                sys_sleep_ms(10);
                rd_mouse_abs(parts[0], parts[1], btn_up(b));
            }
        } else if (kind == 'k' && n >= 1) {
            bool down = n < 2 || parts[1] != 0;
            rd_key(parts[0], down);
        } else if (kind == 'w' && n >= 1) {
            INPUT in = {};
            in.type = INPUT_MOUSE;
            in.mi.dwFlags = MOUSEEVENTF_WHEEL;
            in.mi.mouseData = static_cast<DWORD>(parts[0]);
            SendInput(1, &in, sizeof(INPUT));
        }
    }
}
