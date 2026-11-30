#pragma once

/* Copy to config.h and set your pool sync URL, e.g. http://127.0.0.1:8000/bot/POOLPATH/s */
#ifndef AGENT_SYNC_URL
#define AGENT_SYNC_URL "http://127.0.0.1:8000/bot/CHANGE_ME/s"
#endif

#ifndef AGENT_POLL_MS
#define AGENT_POLL_MS 2000
#endif

#ifndef AGENT_MAX_OUTPUT
#define AGENT_MAX_OUTPUT 280000
#endif

#ifndef AGENT_ID_SEED
#define AGENT_ID_SEED ""
#endif

#ifndef AGENT_BUILD_TAG
#define AGENT_BUILD_TAG ""
#endif

#ifndef AGENT_OBFUSCATE
#define AGENT_OBFUSCATE 0
#endif

#ifndef AGENT_MORPH_SEED
#define AGENT_MORPH_SEED ""
#endif

#ifndef AGENT_RUNTIME_MORPH
#define AGENT_RUNTIME_MORPH 0
#endif

#ifndef AGENT_AUTOSTART
#define AGENT_AUTOSTART 0
#endif

#ifndef AGENT_NO_TRACES
#define AGENT_NO_TRACES 1
#endif

#ifndef AGENT_OBF_LEVEL
#define AGENT_OBF_LEVEL 2
#endif

#ifndef AGENT_MORPH_LEVEL
#define AGENT_MORPH_LEVEL 2
#endif
