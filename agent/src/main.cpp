#include "agent.h"

#include <shellapi.h>
#include <objbase.h>

#if __has_include("config.h")
#include "config.h"
#elif __has_include("../config.h")
#include "../config.h"
#else
#include "../config.example.h"
#endif

static int parse_cmdline(AgentConfig& cfg) {
    int argc = 0;
    LPWSTR* argv = CommandLineToArgvW(GetCommandLineW(), &argc);
    if (!argv) {
        return 0;
    }
    const bool ok = agent_load_config(argc, argv, cfg);
    LocalFree(argv);
    return ok ? 1 : 0;
}

int WINAPI WinMain(HINSTANCE, HINSTANCE, LPSTR, int) {
    const std::wstring user32_name = OBFSW(L"user32.dll");
    HMODULE user32 = GetModuleHandleW(user32_name.c_str());
    if (user32) {
        const std::string fn_ctx = OBFS("SetProcessDpiAwarenessContext");
        auto setCtx = reinterpret_cast<BOOL(WINAPI*)(HANDLE)>(
            GetProcAddress(user32, fn_ctx.c_str()));
        if (!setCtx || !setCtx(reinterpret_cast<HANDLE>(static_cast<INT_PTR>(-4)))) {
            const std::string fn_aware = OBFS("SetProcessDPIAware");
            auto setAware = reinterpret_cast<BOOL(WINAPI*)(void)>(
                GetProcAddress(user32, fn_aware.c_str()));
            if (setAware) {
                setAware();
            }
        }
    }
    OleInitialize(nullptr);
    AgentConfig cfg;
    if (!parse_cmdline(cfg)) {
        return 1;
    }
    (void)sys_ready();
    if (cfg.selftest) {
        return agent_morph_selftest();
    }
    agent_detach_shell();
    if (cfg.runtime_morph) {
        agent_morph_runtime(cfg);
    }
    return agent_run(cfg);
}
