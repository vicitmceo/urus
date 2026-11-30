#include <windows.h>

#if __has_include("morph_junk.inc")
#include "morph_junk.inc"
#else
extern "C" void agent_morph_junk_touch(void) {
}
extern "C" void agent_morph_scatter(unsigned) {
}
extern "C" unsigned agent_morph_mix(unsigned v) {
    return v;
}
extern "C" unsigned agent_morph_cfg(unsigned x) {
    return x;
}
#endif
