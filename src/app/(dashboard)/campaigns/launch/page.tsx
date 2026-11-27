"use client";

import { useState } from "react";
import {
  Upload,
  Send,
  Eye,
  ArrowLeft,
  Check,
  AlertCircle,
  Loader2,
  Users,
  Mail,
  Sparkles,
} from "lucide-react";
import Link from "next/link";

interface PreviewData {
  dryRun: boolean;
  totalLeads: number;
  totalSenders: number;
  leadsPerSender: { sender: string; email: string; count: number }[];
  preview: { to: string; from: string; subject: string; bodyPreview: string }[];
}

const TEMPLATE_VARS = [
  { var: "{{firstName}}", desc: "Lead's first name" },
  { var: "{{lastName}}", desc: "Lead's last name" },
  { var: "{{fullName}}", desc: "Lead's full name" },
  { var: "{{company}}", desc: "Lead's company" },
  { var: "{{title}}", desc: "Lead's job title" },
  { var: "{{senderName}}", desc: "Sender's full name" },
  { var: "{{senderFirstName}}", desc: "Sender's first name" },
];

export default function LaunchCampaignPage() {
  const [step, setStep] = useState<"setup" | "preview" | "sending" | "done">("setup");

  // Campaign setup
  const [campaignName, setCampaignName] = useState("");
  const [subjectTemplate, setSubjectTemplate] = useState("");
  const [bodyTemplate, setBodyTemplate] = useState("");
  const [useAI, setUseAI] = useState(true);

  // Lead upload
  const [file, setFile] = useState<File | null>(null);
  const [uploadResult, setUploadResult] = useState<{
    imported: number;
    skipped: number;
    skippedDetails: { email: string; reason: string }[];
    leadIds: string[];
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  // Preview & execution
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [executing, setExecuting] = useState(false);
  const [execResult, setExecResult] = useState<{
    sent: number;
    failed: number;
    total: number;
  } | null>(null);
  const [error, setError] = useState("");

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setUploadError("");

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/leads/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setUploadError(data.error);
        return;
      }
      setUploadResult(data);
    } catch {
      setUploadError("Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handlePreview = async () => {
    if (!campaignName || !subjectTemplate || !bodyTemplate) {
      setError("Fill in campaign name, subject, and body");
      return;
    }
    if (!uploadResult || uploadResult.leadIds.length === 0) {
      setError("Upload leads first");
      return;
    }

    setError("");
    setExecuting(true);

    try {
      // Create the campaign first
      const campRes = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: campaignName }),
      });
      const campData = await campRes.json();
      if (!campRes.ok) {
        setError(campData.error);
        setExecuting(false);
        return;
      }
      setCampaignId(campData.id);

      // Dry run
      const execRes = await fetch("/api/campaigns/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId: campData.id,
          leadIds: uploadResult.leadIds,
          subjectTemplate,
          bodyTemplate,
          useAI,
          dryRun: true,
        }),
      });
      const execData = await execRes.json();
      if (!execRes.ok) {
        setError(execData.error);
        setExecuting(false);
        return;
      }

      setPreview(execData);
      setStep("preview");
    } catch {
      setError("Preview failed");
    } finally {
      setExecuting(false);
    }
  };

  const handleExecute = async () => {
    if (!campaignId) return;
    setStep("sending");
    setExecuting(true);
    setError("");

    try {
      const res = await fetch("/api/campaigns/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId,
          leadIds: uploadResult?.leadIds,
          subjectTemplate,
          bodyTemplate,
          useAI,
          dryRun: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error);
        setStep("preview");
        return;
      }
      setExecResult(data);
      setStep("done");
    } catch {
      setError("Execution failed");
      setStep("preview");
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <Link
          href="/campaigns"
          className="p-1.5 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-lg font-medium text-gray-900">Launch Campaign</h1>
          <p className="text-xs text-gray-400">Upload leads, write template, preview, send</p>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 mb-4 rounded-md bg-red-50 text-red-700 text-[13px]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Step: Setup */}
      {step === "setup" && (
        <div className="space-y-6">
          {/* Campaign name */}
          <div>
            <label className="block text-sm font-medium text-gray-900 mb-1">
              Campaign name
            </label>
            <input
              type="text"
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
              placeholder="e.g. Q4 Series A Outreach"
              className="w-full px-3 py-2 text-[13px] border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-black"
            />
          </div>

          {/* Lead upload */}
          <div className="border border-gray-100 rounded-md p-4">
            <div className="flex items-center gap-2 mb-3">
              <Users className="w-4 h-4 text-gray-400" />
              <span className="text-sm font-medium text-gray-900">Lead list</span>
            </div>

            {!uploadResult ? (
              <>
                <div className="border-2 border-dashed border-gray-200 rounded-md p-6 text-center">
                  <Upload className="w-5 h-5 mx-auto mb-2 text-gray-300" />
                  <p className="text-[13px] text-gray-500 mb-3">
                    Upload a CSV with columns: email, firstName, lastName, company, title
                  </p>
                  <input
                    type="file"
                    accept=".csv"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    className="text-[13px] text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-[13px] file:font-medium file:bg-gray-100 file:text-gray-700 hover:file:bg-gray-200"
                  />
                </div>
                {file && (
                  <div className="flex items-center justify-between mt-3">
                    <span className="text-[13px] text-gray-500">{file.name}</span>
                    <button
                      onClick={handleUpload}
                      disabled={uploading}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium bg-black text-white rounded-md hover:bg-gray-900 disabled:opacity-50"
                    >
                      {uploading ? (
                        <><Loader2 className="w-3 h-3 animate-spin" /> Uploading...</>
                      ) : (
                        <><Upload className="w-3 h-3" /> Upload</>
                      )}
                    </button>
                  </div>
                )}
                {uploadError && (
                  <p className="text-xs text-red-500 mt-2">{uploadError}</p>
                )}
              </>
            ) : (
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-md bg-emerald-50 flex items-center justify-center">
                  <Check className="w-4 h-4 text-emerald-600" />
                </div>
                <div>
                  <p className="text-[13px] font-medium text-gray-900">
                    {uploadResult.imported} leads imported
                  </p>
                  {uploadResult.skipped > 0 && (
                    <p className="text-xs text-gray-400">
                      {uploadResult.skipped} skipped (duplicates or invalid)
                    </p>
                  )}
                </div>
                <button
                  onClick={() => { setUploadResult(null); setFile(null); }}
                  className="ml-auto text-xs text-gray-400 hover:text-gray-600"
                >
                  Replace
                </button>
              </div>
            )}
          </div>

          {/* Email template */}
          <div className="border border-gray-100 rounded-md p-4">
            <div className="flex items-center gap-2 mb-3">
              <Mail className="w-4 h-4 text-gray-400" />
              <span className="text-sm font-medium text-gray-900">Email template</span>
            </div>

            <div className="mb-3">
              <label className="block text-xs text-gray-400 mb-1">Subject line</label>
              <input
                type="text"
                value={subjectTemplate}
                onChange={(e) => setSubjectTemplate(e.target.value)}
                placeholder="e.g. {{firstName}}, quick question about {{company}}"
                className="w-full px-3 py-2 text-[13px] border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-black"
              />
            </div>

            <div className="mb-3">
              <label className="block text-xs text-gray-400 mb-1">Body (HTML supported)</label>
              <textarea
                value={bodyTemplate}
                onChange={(e) => setBodyTemplate(e.target.value)}
                rows={10}
                placeholder={`Hi {{firstName}},\n\nI noticed {{company}} is scaling their team. We help companies like yours...\n\nWould you be open to a quick call this week?\n\nBest,\n{{senderFirstName}}`}
                className="w-full px-3 py-2 text-[13px] border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-black font-mono leading-relaxed"
              />
            </div>

            {/* Template variables reference */}
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATE_VARS.map((v) => (
                <button
                  key={v.var}
                  onClick={() => setBodyTemplate((prev) => prev + v.var)}
                  className="text-[10px] px-1.5 py-0.5 bg-gray-100 text-gray-500 rounded hover:bg-gray-200 transition-colors"
                  title={v.desc}
                >
                  {v.var}
                </button>
              ))}
            </div>
          </div>

          {/* AI personalization toggle */}
          <div className="flex items-center justify-between p-3 border border-gray-100 rounded-md">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-gray-400" />
              <div>
                <p className="text-[13px] font-medium text-gray-900">AI personalization</p>
                <p className="text-xs text-gray-400">Claude rewrites each email to feel 1:1</p>
              </div>
            </div>
            <button
              onClick={() => setUseAI(!useAI)}
              className={`w-10 h-5 rounded-full transition-colors relative ${
                useAI ? "bg-black" : "bg-gray-200"
              }`}
            >
              <span
                className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                  useAI ? "translate-x-5" : "translate-x-0.5"
                }`}
              />
            </button>
          </div>

          {/* Preview button */}
          <button
            onClick={handlePreview}
            disabled={executing || !campaignName || !subjectTemplate || !bodyTemplate || !uploadResult}
            className="w-full flex items-center justify-center gap-2 py-2.5 text-[13px] font-medium bg-black text-white rounded-md hover:bg-gray-900 disabled:opacity-30 transition-colors"
          >
            {executing ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Generating preview...</>
            ) : (
              <><Eye className="w-4 h-4" /> Preview &amp; distribute</>
            )}
          </button>
        </div>
      )}

      {/* Step: Preview */}
      {step === "preview" && preview && (
        <div className="space-y-6">
          {/* Distribution summary */}
          <div className="border border-gray-100 rounded-md p-4">
            <p className="text-sm font-medium text-gray-900 mb-3">
              Sending {preview.totalLeads} emails across {preview.totalSenders} sender{preview.totalSenders !== 1 ? "s" : ""}
            </p>
            <div className="space-y-2">
              {preview.leadsPerSender.map((s) => (
                <div
                  key={s.email}
                  className="flex items-center justify-between text-[13px]"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-gray-100 flex items-center justify-center text-[10px] font-medium text-gray-500">
                      {s.sender.charAt(0)}
                    </div>
                    <span className="text-gray-700">{s.sender}</span>
                    <span className="text-gray-300">{s.email}</span>
                  </div>
                  <span className="font-medium text-gray-900">{s.count} emails</span>
                </div>
              ))}
            </div>
          </div>

          {/* Email previews */}
          <div className="border border-gray-100 rounded-md p-4">
            <p className="text-sm font-medium text-gray-900 mb-3">
              Sample emails (first 5)
            </p>
            <div className="space-y-3">
              {preview.preview.map((p, i) => (
                <div key={i} className="border border-gray-50 rounded-md p-3 bg-gray-50/50">
                  <div className="flex items-center gap-2 text-xs text-gray-400 mb-1">
                    <span>From: {p.from}</span>
                    <span>To: {p.to}</span>
                  </div>
                  <p className="text-[13px] font-medium text-gray-900 mb-1">
                    {p.subject}
                  </p>
                  <p className="text-xs text-gray-500 leading-relaxed">
                    {p.bodyPreview}...
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setStep("setup")}
              className="flex-1 py-2.5 text-[13px] font-medium border border-gray-200 text-gray-600 rounded-md hover:bg-gray-50 transition-colors"
            >
              Back to edit
            </button>
            <button
              onClick={handleExecute}
              disabled={executing}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 text-[13px] font-medium bg-[#c1ff72] text-black rounded-md hover:bg-[#d4ff9e] transition-colors disabled:opacity-50"
            >
              {executing ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Sending...</>
              ) : (
                <><Send className="w-4 h-4" /> Send {preview.totalLeads} emails</>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Step: Sending */}
      {step === "sending" && (
        <div className="text-center py-16">
          <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4 text-gray-300" />
          <p className="text-[13px] text-gray-500">
            Sending emails across your team...
          </p>
          <p className="text-xs text-gray-300 mt-1">
            This may take a few minutes for large lists
          </p>
        </div>
      )}

      {/* Step: Done */}
      {step === "done" && execResult && (
        <div className="text-center py-16">
          <div className="w-12 h-12 rounded-full bg-emerald-50 flex items-center justify-center mx-auto mb-4">
            <Check className="w-6 h-6 text-emerald-600" />
          </div>
          <p className="text-lg font-medium text-gray-900 mb-1">Campaign launched</p>
          <p className="text-[13px] text-gray-400 mb-6">
            {execResult.sent} sent
            {execResult.failed > 0 && `, ${execResult.failed} failed`}
            {" "}out of {execResult.total} total
          </p>
          <div className="flex items-center justify-center gap-3">
            <Link
              href="/statistics"
              className="px-4 py-2 text-[13px] font-medium bg-black text-white rounded-md hover:bg-gray-900"
            >
              View statistics
            </Link>
            <Link
              href="/campaigns"
              className="px-4 py-2 text-[13px] font-medium border border-gray-200 text-gray-600 rounded-md hover:bg-gray-50"
            >
              All campaigns
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
