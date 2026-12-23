import { consent } from "./help";
const permission = "lesy.help.permission";
export function permitted() {
  try {
    return localStorage.getItem(permission) === consent;
  } catch {
    return false;
  }
}
export function allowHelp(allow: boolean) {
  try {
    if (allow) localStorage.setItem(permission, consent);
    else localStorage.removeItem(permission);
    return true;
  } catch {
    return false;
  }
}
export function dismissTip() {
  try {
    localStorage.setItem("lesy.tip", "1");
  } catch {}
  window.dispatchEvent(new Event("lesy-tip-dismissed"));
}
