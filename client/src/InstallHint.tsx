import { useEffect, useState } from "react";
import { Share, SquarePlus, X } from "lucide-react";
import { canPrompt, dismissHint, hintDismissed, isInstalled, isIos, onInstallChange, promptInstall } from "./install";
import { LogoMark } from "./ui";

/**
 * One-time "Add FairSplit to your home screen" card on phones (App renders it only there). Android Chrome gets an
 * Install button (beforeinstallprompt); iPhone Safari gets the Share → Add to Home Screen steps. Closing it, or
 * installing, hides it for good on this browser.
 */
export default function InstallHint() {
  const [, refresh] = useState(0);
  useEffect(() => onInstallChange(() => refresh(n => n + 1)), []);
  if (hintDismissed() || isInstalled()) return null;
  const ios = isIos();
  if (!ios && !canPrompt()) return null;

  return (
    <aside className="install-hint" aria-label="Install FairSplit">
      <span className="install-icon" aria-hidden="true"><LogoMark size={26} /></span>
      <div className="install-text">
        <b>Add FairSplit to your home screen</b>
        {ios
          ? <small>Tap <Share size={14} aria-label="Share" className="inline-icon" /> Share, then <SquarePlus size={14} aria-hidden="true" className="inline-icon" /> Add to Home Screen.</small>
          : <small>Opens like an app, full screen, one tap away.</small>}
      </div>
      {!ios && <button data-sound="click" className="btn primary sm" onClick={promptInstall}>Install</button>}
      <button className="icon-btn ghost" onClick={dismissHint} aria-label="Dismiss install hint"><X size={18} /></button>
    </aside>
  );
}
