// Shared heading for the Worlds and Servers tabs: one "Worlds and servers"
// title with a segmented control that switches between the two routes.

import { useNavigate } from "react-router";

import { SegmentedControl } from "@/components/ui/segmented-control";

type WorldsOrServers = "worlds" | "servers";

interface WorldsServersHeaderProps {
  /** The instance whose worlds or servers are shown. */
  instanceId: string;
  /** Which of the two routes is active. */
  active: WorldsOrServers;
}

/** Heading plus Worlds/Servers segmented switch. */
export function WorldsServersHeader({
  instanceId,
  active,
}: WorldsServersHeaderProps) {
  const navigate = useNavigate();

  return (
    <div className="flex shrink-0 flex-col gap-4">
      <h2 className="text-title font-medium text-foreground">Worlds and servers</h2>
      {/* Wrapped so the inline-flex switch hugs its labels instead of being
          stretched to the full column width (same as PacksPanel). */}
      <div className="shrink-0 self-start">
        <SegmentedControl<WorldsOrServers>
          value={active}
          ariaLabel="Worlds or servers"
          onValueChange={(next) => {
            navigate(`/instances/${encodeURIComponent(instanceId)}/${next}`);
          }}
          options={[
            { value: "worlds", label: "Worlds" },
            { value: "servers", label: "Servers" },
          ]}
        />
      </div>
    </div>
  );
}
