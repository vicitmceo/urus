include!(concat!(env!("OUT_DIR"), "/baked.rs"));

#[derive(Clone, Debug)]
pub struct AgentConfig {
    pub sync_url: String,
    pub poll_ms: u32,
    pub max_output: usize,
    pub agent_id: String,
    pub build_tag: String,
    pub autostart: bool,
}

impl AgentConfig {
    pub fn load() -> Option<Self> {
        crate::morph::oep_unlock();
        let mut cfg = Self {
            sync_url: sync_url(),
            poll_ms: POLL_MS,
            max_output: MAX_OUTPUT,
            agent_id: String::new(),
            build_tag: build_tag(),
            autostart: AUTOSTART,
        };
        let args: Vec<String> = std::env::args().collect();
        for a in args.iter().skip(1) {
            if let Some(v) = a.strip_prefix("--sync=") {
                cfg.sync_url = v.to_string();
            } else if let Some(v) = a.strip_prefix("--id=") {
                cfg.agent_id = v.to_string();
            }
        }
        crate::persist::agent_id_ensure(&mut cfg);
        if CHAIN_ON {
            if let Some(u) = crate::chain::resolve_sync_url() {
                cfg.sync_url = u;
            }
        }
        Some(cfg)
    }
}
