// ダークモードの切り替えの仕組み。
// 保存した値がなければ端末の設定（prefers-color-scheme）に従い、あれば <html data-theme> で固定する。
// CSS は semantic.css の color-scheme と light-dark() でこの属性に付いていく。

export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "color-scheme";

const DARK_QUERY = "(prefers-color-scheme: dark)";

// <head> で描く前に動かす。保存した値を <html> に付けるだけ
export const applyStoredThemeScript = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}})()`;

function systemTheme(): Theme {
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

function storedTheme(): Theme | null {
  const value = document.documentElement.dataset.theme;
  return value === "light" || value === "dark" ? value : null;
}

export function renderedTheme(): Theme {
  return storedTheme() ?? systemTheme();
}

function applyTheme(theme: Theme | null) {
  if (theme) {
    document.documentElement.dataset.theme = theme;
  } else {
    delete document.documentElement.dataset.theme;
  }
}

// 見えているテーマの反対にする。端末の設定と同じになるなら、保存した値を消して端末に合わせる
export function toggleTheme() {
  const target: Theme = renderedTheme() === "dark" ? "light" : "dark";
  const override = target === systemTheme() ? null : target;
  applyTheme(override);
  try {
    if (override) {
      localStorage.setItem(THEME_STORAGE_KEY, override);
    } else {
      localStorage.removeItem(THEME_STORAGE_KEY);
    }
  } catch {
    // 保存できなくても、このページの見た目は切り替わっている
  }
}

// 端末の設定・ほかのタブでの切り替え・このタブでの切り替えを見張る
export function subscribeTheme(onChange: () => void) {
  const media = window.matchMedia(DARK_QUERY);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    applyTheme(event.newValue === "light" || event.newValue === "dark" ? event.newValue : null);
  };
  const observer = new MutationObserver(onChange);

  media.addEventListener("change", onChange);
  window.addEventListener("storage", onStorage);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  return () => {
    media.removeEventListener("change", onChange);
    window.removeEventListener("storage", onStorage);
    observer.disconnect();
  };
}
