import { Users2 } from "lucide-react";

export default function LinkedInPage() {
  return (
    <div className="max-w-6xl mx-auto">
      <h1 className="text-lg font-medium text-gray-900 mb-1">LinkedIn</h1>
      <p className="text-xs text-gray-400 mb-6">
        Weekly outreach metrics and data sheet
      </p>
      <div className="text-center py-20">
        <Users2 className="w-8 h-8 mx-auto mb-3 text-gray-200" />
        <p className="text-[13px] text-gray-400">
          LinkedIn table coming in PR #6
        </p>
      </div>
    </div>
  );
}
