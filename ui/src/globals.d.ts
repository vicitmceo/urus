interface DashTabStatus {
  status?: string;
  title?: string;
  text?: string;
}

interface Window {
  IS_ADMIN: boolean;
  MY_TG_ID: number;
  NEEDS_ONBOARDING: boolean;
  DASH_CSRF: string;
  FETCH_OPTS: RequestInit;
  STATS_API: string;
  DASH_BASE: string;
  SITE_ORIGIN: string;
  LANG: string;
  DASH_TAB_STATUS: Record<string, DashTabStatus>;
  DASH_TAB_WORKS_I18N: Record<string, string>;
  I18N: Record<string, string>;
  t: (key: string, vars?: Record<string, string | number>) => string;
  cfmdOpen?: () => void;
  __cfmdWant?: number;
}

declare const IS_ADMIN: boolean;
declare const MY_TG_ID: number;
declare const NEEDS_ONBOARDING: boolean;
declare const DASH_CSRF: string;
declare const FETCH_OPTS: RequestInit;
declare const STATS_API: string;
declare const DASH_BASE: string;
declare const SITE_ORIGIN: string;
declare const LANG: string;
declare function t(key: string, vars?: Record<string, string | number>): string;
