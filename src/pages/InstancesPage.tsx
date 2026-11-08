// Instances page: lists the user's game instances. For now it only has an
// empty state — real data comes with the instance model phase.

import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Shows all game instances, or an empty state when there are none. */
export default function InstancesPage() {
  return (
    <div>
      <h1 className="mb-6 text-xl font-semibold">Instances</h1>

      {/* Empty state — shown until real instances exist. */}
      <div className="flex flex-col items-center justify-center gap-4 rounded-lg border border-dashed py-24">
        <p className="text-muted-foreground text-sm">No instances yet</p>
        {/* Placeholder action; wiring up the install flow comes later. */}
        <Button onClick={() => console.log("Create instance clicked")}>
          <Plus className="size-4" />
          Create instance
        </Button>
      </div>
    </div>
  );
}
