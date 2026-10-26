import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Modal, money } from "./ui";
import { useToast } from "./toast";

/** upi://pay deep link understood by every UPI app (GPay, PhonePe, Paytm, BHIM). */
export function upiLink({ upiId, name, amountCents, note }: { upiId: string; name: string; amountCents: number; note: string }) {
  const q = new URLSearchParams({ pa: upiId, pn: name, am: (amountCents / 100).toFixed(2), cu: "INR", tn: note });
  return `upi://pay?${q.toString().replace(/\+/g, "%20")}`;
}
/** Demo accounts use @fairsplit, which is not a real bank handle. */
export const isDemoUpi = (upiId: string) => upiId.toLowerCase().endsWith("@fairsplit");
const onPhone = () => window.matchMedia("(max-width: 760px), (pointer: coarse)").matches;

type Props = { receiver: { name: string; upiId: string }; amountCents: number; groupName: string; onPaid: () => void };

/** "Pay ₹X via UPI": opens the UPI app on phones, a QR code on desktop; then asks whether it went through. */
export default function UpiPay({ receiver, amountCents, groupName, onPaid }: Props) {
  const [mode, setMode] = useState<"qr" | "confirm">();
  const link = upiLink({ upiId: receiver.upiId, name: receiver.name, amountCents, note: `FairSplit ${groupName}` });
  // The handoff card already shows the amount in large type.
  const label = "Pay via UPI";

  return (
    <>
      {onPhone()
        // Let the browser follow the upi:// link, then ask on return.
        ? <a data-sound="click" className="btn sm primary" aria-label={`Pay ${money(amountCents)} to ${receiver.name} via UPI`} href={link} onClick={() => setTimeout(() => setMode("confirm"), 400)}>{label}</a>
        : <button data-sound="click" className="btn sm primary" aria-label={`Pay ${money(amountCents)} to ${receiver.name} via UPI`} onClick={() => setMode("qr")}>{label}</button>}
      {mode === "qr" && <QrModal receiver={receiver} amountCents={amountCents} link={link} onClose={() => setMode(undefined)} onPaid={() => setMode("confirm")} />}
      <Modal open={mode === "confirm"} title="Did you complete the payment?" onClose={() => setMode(undefined)}
        footer={<>
          <button data-sound="click" className="btn" onClick={() => setMode(undefined)}>Not yet</button>
          <button data-sound="click" className="btn primary" data-autofocus onClick={() => { setMode(undefined); onPaid(); }}>Yes, mark as paid</button>
        </>}>
        <p>If {money(amountCents)} reached {receiver.name}, record it so they can confirm it and the balances update.</p>
      </Modal>
    </>
  );
}

function QrModal({ receiver, amountCents, link, onClose, onPaid }: { receiver: Props["receiver"]; amountCents: number; link: string; onClose: () => void; onPaid: () => void }) {
  const [qr, setQr] = useState("");
  const toast = useToast();
  useEffect(() => { QRCode.toDataURL(link, { margin: 1, width: 400, errorCorrectionLevel: "M" }).then(setQr).catch(() => setQr("")); }, [link]);

  async function copy() {
    try { await navigator.clipboard.writeText(receiver.upiId); toast("UPI ID copied"); }
    catch { toast("Couldn't copy. Select the UPI ID and copy it manually.", "error"); }
  }

  return (
    <Modal open title={`Pay ${receiver.name} ${money(amountCents)}`} onClose={onClose}
      footer={<>
        <button data-sound="click" className="btn" onClick={onClose}>Close</button>
        <button data-sound="click" className="btn primary" onClick={onPaid}>I've paid</button>
      </>}>
      {isDemoUpi(receiver.upiId) && <p className="demo-note">Demo account: don't send real money. This UPI ID isn't connected to a bank.</p>}
      <div className="upi-qr">
        {qr ? <img src={qr} alt={`UPI QR code to pay ${receiver.name} ${money(amountCents)}`} /> : <div className="skel" style={{ width: 200, height: 200 }} />}
        <p className="hint">Scan with any UPI app. The amount and a note are filled in for you.</p>
      </div>
      <div className="upi-id">
        <code>{receiver.upiId}</code>
        <button className="link" onClick={copy}>Copy UPI ID</button>
      </div>
    </Modal>
  );
}
