"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import {
  User,
  Mail,
  Shield,
  Smartphone,
  Monitor,
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  LogOut,
  QrCode,
  Key,
} from "lucide-react";

interface ActiveSession {
  id: string;
  device: string;
  browser: string;
  location: string;
  lastActive: string;
  isCurrent: boolean;
}

export default function SettingsPage() {
  const { data: session } = useSession();
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [showMfaSetup, setShowMfaSetup] = useState(false);

  // Placeholder data
  const isGmailConnected = false;
  const lastLogin = "Never";
  const activeSessions: ActiveSession[] = [
    {
      id: "current",
      device: "Desktop",
      browser: "Chrome on Windows",
      location: "Current session",
      lastActive: "Now",
      isCurrent: true,
    },
  ];

  return (
    <div className="max-w-2xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-sm font-medium text-gray-900">Settings</h1>
        <p className="text-xs text-gray-400 mt-1">
          Manage your account, connections, and security preferences
        </p>
      </div>

      {/* Profile Section */}
      <section className="border-b border-gray-100 pb-6 mb-6">
        <div className="flex items-center gap-2 mb-4">
          <User className="w-4 h-4 text-gray-400" />
          <h2 className="text-sm font-medium text-gray-900">Profile</h2>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs text-gray-400 mb-1">Full Name</label>
            <div className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-md text-[13px] text-gray-900">
              {session?.user?.name || "Not set"}
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Email Address</label>
            <div className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-md text-[13px] text-gray-900">
              {session?.user?.email || "Not set"}
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Role</label>
            <div className="px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-md text-[13px] text-gray-900">
              Team Member
            </div>
          </div>
        </div>

        <p className="text-xs text-gray-300 mt-3">
          Profile details are managed by your organization administrator.
        </p>
      </section>

      {/* Gmail Connection Section */}
      <section className="border-b border-gray-100 pb-6 mb-6">
        <div className="flex items-center gap-2 mb-4">
          <Mail className="w-4 h-4 text-gray-400" />
          <h2 className="text-sm font-medium text-gray-900">Gmail Connection</h2>
        </div>

        <div className="flex items-center justify-between p-3 rounded-md border border-gray-200 bg-white">
          <div className="flex items-center gap-3">
            {isGmailConnected ? (
              <CheckCircle2 className="w-4 h-4 text-gray-900" />
            ) : (
              <XCircle className="w-4 h-4 text-gray-300" />
            )}
            <div>
              <p className="text-[13px] font-medium text-gray-900">
                {isGmailConnected ? "Connected" : "Not Connected"}
              </p>
              <p className="text-xs text-gray-400">
                {isGmailConnected
                  ? session?.user?.email || "Connected account"
                  : "No Gmail account linked."}
              </p>
            </div>
          </div>
          <button
            className={`rounded-md text-[13px] font-medium px-3 py-1.5 transition-colors flex items-center gap-1.5 ${
              isGmailConnected
                ? "border border-gray-200 text-gray-400 hover:text-gray-900 hover:bg-gray-50"
                : "bg-black text-white hover:bg-gray-900"
            }`}
          >
            <RefreshCw className="w-3 h-3" />
            {isGmailConnected ? "Reconnect" : "Connect Gmail"}
          </button>
        </div>

        <p className="text-xs text-gray-300 mt-3">
          Maggie only accesses campaign-labeled emails. Your personal emails are never read or stored.
        </p>
      </section>

      {/* MFA Section */}
      <section className="border-b border-gray-100 pb-6 mb-6">
        <div className="flex items-center gap-2 mb-4">
          <Smartphone className="w-4 h-4 text-gray-400" />
          <h2 className="text-sm font-medium text-gray-900">Multi-Factor Authentication</h2>
        </div>

        <div className="flex items-center justify-between p-3 rounded-md border border-gray-200 bg-white mb-3">
          <div className="flex items-center gap-3">
            {mfaEnabled ? (
              <CheckCircle2 className="w-4 h-4 text-gray-900" />
            ) : (
              <Shield className="w-4 h-4 text-gray-300" />
            )}
            <div>
              <p className="text-[13px] font-medium text-gray-900">
                {mfaEnabled ? "MFA Enabled" : "MFA Not Enabled"}
              </p>
              <p className="text-xs text-gray-400">
                {mfaEnabled
                  ? "Your account is protected with two-factor authentication."
                  : "We recommend enabling MFA to secure your account."}
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              if (mfaEnabled) {
                setMfaEnabled(false);
                setShowMfaSetup(false);
              } else {
                setShowMfaSetup(true);
              }
            }}
            className={`rounded-md text-[13px] font-medium px-3 py-1.5 transition-colors ${
              mfaEnabled
                ? "border border-gray-200 text-red-600 hover:bg-red-50"
                : "bg-black text-white hover:bg-gray-900"
            }`}
          >
            {mfaEnabled ? "Disable MFA" : "Enable MFA"}
          </button>
        </div>

        {showMfaSetup && !mfaEnabled && (
          <div className="p-4 rounded-md border border-gray-200 bg-white">
            <h4 className="text-sm font-medium text-gray-900 mb-3">
              Set up authenticator app
            </h4>
            <div className="flex items-start gap-5">
              <div className="w-36 h-36 rounded-md border border-dashed border-gray-200 bg-gray-50 flex flex-col items-center justify-center shrink-0">
                <QrCode className="w-8 h-8 text-gray-200 mb-1.5" />
                <span className="text-xs text-gray-300 text-center px-2">
                  QR code will appear here
                </span>
              </div>
              <div className="space-y-3 flex-1">
                <div>
                  <p className="text-xs text-gray-400 mb-0.5">
                    1. Install an authenticator app (Google Authenticator, Authy, etc.)
                  </p>
                  <p className="text-xs text-gray-400 mb-0.5">
                    2. Scan the QR code with your app
                  </p>
                  <p className="text-xs text-gray-400 mb-3">
                    3. Enter the 6-digit verification code below
                  </p>
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Verification Code
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="000000"
                      className="w-28 px-3 py-1.5 text-[13px] border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-black tracking-widest text-center font-mono"
                    />
                    <button className="bg-black text-white text-[13px] font-medium rounded-md px-3 py-1.5 hover:bg-gray-900 transition-colors">
                      Verify
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Security Section */}
      <section className="pb-6">
        <div className="flex items-center gap-2 mb-4">
          <Key className="w-4 h-4 text-gray-400" />
          <h2 className="text-sm font-medium text-gray-900">Security</h2>
        </div>

        {/* Last Login */}
        <div className="flex items-center gap-3 p-3 rounded-md border border-gray-200 bg-white mb-4">
          <Clock className="w-4 h-4 text-gray-400" />
          <div>
            <p className="text-[13px] font-medium text-gray-900">Last Login</p>
            <p className="text-xs text-gray-400">{lastLogin}</p>
          </div>
        </div>

        {/* Active Sessions */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-medium text-gray-900">Active Sessions</h4>
            <button className="text-xs text-red-600 hover:text-red-500 transition-colors">
              Sign out all other sessions
            </button>
          </div>

          <div className="space-y-2">
            {activeSessions.map((sess) => (
              <div
                key={sess.id}
                className="flex items-center justify-between p-3 rounded-md border border-gray-200 bg-white"
              >
                <div className="flex items-center gap-3">
                  <Monitor className="w-4 h-4 text-gray-400" />
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-[13px] font-medium text-gray-900">
                        {sess.browser}
                      </p>
                      {sess.isCurrent && (
                        <span className="text-xs font-medium px-1.5 py-0.5 rounded-md bg-gray-100 text-gray-500">
                          Current
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-400">
                      {sess.location} &middot; {sess.lastActive}
                    </p>
                  </div>
                </div>
                {!sess.isCurrent && (
                  <button
                    className="p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                    title="Sign out this session"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
