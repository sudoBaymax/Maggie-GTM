"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Shield } from "lucide-react";

export default function MfaSetupPage() {
  const router = useRouter();
  const [step, setStep] = useState<"scan" | "verify">("scan");
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const initMfa = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/mfa");
      const data = await res.json();
      if (data.error) {
        setError(data.error);
        return;
      }
      setQrCode(data.qrCodeUrl);
      setSecret(data.secret);
      setStep("scan");
    } catch {
      setError("Failed to initialize MFA");
    } finally {
      setLoading(false);
    }
  };

  const verifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();

      if (data.error) {
        setError(data.error);
        setLoading(false);
        return;
      }

      router.push("/settings?mfa=enabled");
    } catch {
      setError("Failed to verify MFA");
      setLoading(false);
    }
  };

  useEffect(() => {
    initMfa();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-black px-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#c1ff72]/20 text-black mb-4">
            <Shield className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-bold text-white">Set Up Two-Factor Authentication</h1>
          <p className="text-white/50 text-sm mt-1">
            Scan the QR code with your authenticator app
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-2xl p-6">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm mb-4">
              {error}
            </div>
          )}

          {loading && !qrCode && (
            <div className="text-center py-8 text-gray-400">
              Generating your MFA secret...
            </div>
          )}

          {qrCode && step === "scan" && (
            <>
              <div className="flex justify-center mb-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrCode} alt="MFA QR Code" className="w-48 h-48" />
              </div>
              <div className="text-center mb-4">
                <p className="text-xs text-gray-400 mb-1">
                  Or enter this code manually:
                </p>
                <code className="text-sm bg-gray-100 px-3 py-1.5 rounded font-mono select-all">
                  {secret}
                </code>
              </div>
              <button
                onClick={() => setStep("verify")}
                className="w-full py-2.5 bg-[#c1ff72] text-black rounded-lg font-bold hover:bg-[#d4ff9e] transition-colors"
              >
                I&apos;ve scanned the code
              </button>
            </>
          )}

          {step === "verify" && (
            <form onSubmit={verifyMfa} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Enter the 6-digit code from your app
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  maxLength={6}
                  required
                  className="w-full px-3 py-2.5 border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#c1ff72] text-center text-lg tracking-widest font-mono"
                  placeholder="000000"
                  autoFocus
                />
              </div>
              <button
                type="submit"
                disabled={loading || code.length !== 6}
                className="w-full py-2.5 bg-[#c1ff72] text-black rounded-lg font-bold hover:bg-[#d4ff9e] transition-colors disabled:opacity-50"
              >
                {loading ? "Verifying..." : "Verify & Enable MFA"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
