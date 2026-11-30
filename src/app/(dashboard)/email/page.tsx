import { Mail } from "lucide-react";

export default function EmailPage() {
  return (
    <div className="max-w-6xl mx-auto">
      <h1 className="text-lg font-medium text-gray-900 mb-1">Email</h1>
      <p className="text-xs text-gray-400 mb-6">
        Instantly status, inboxes, replies, analytics
      </p>
      <div className="text-center py-20">
        <Mail className="w-8 h-8 mx-auto mb-3 text-gray-200" />
        <p className="text-[13px] text-gray-400">
          Email dashboard coming in PR #2
        </p>
      </div>
    </div>
  );
}
