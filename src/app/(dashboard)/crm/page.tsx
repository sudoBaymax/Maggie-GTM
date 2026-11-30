import { Kanban } from "lucide-react";

export default function CrmPage() {
  return (
    <div className="max-w-6xl mx-auto">
      <h1 className="text-lg font-medium text-gray-900 mb-1">CRM</h1>
      <p className="text-xs text-gray-400 mb-6">
        HubSpot deal pipeline — all deals, always current
      </p>
      <div className="text-center py-20">
        <Kanban className="w-8 h-8 mx-auto mb-3 text-gray-200" />
        <p className="text-[13px] text-gray-400">Deal board coming in PR #5</p>
      </div>
    </div>
  );
}
