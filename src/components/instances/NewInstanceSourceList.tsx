// Source switch for the new-instance page: start from scratch or import an
// existing pack/archive. Only sources supported by the backend are offered.

import { SegmentedControl } from "@/components/ui/segmented-control";

/** A source that can create an instance. */
export type NewInstanceSource = "scratch" | "import";

interface NewInstanceSourceListProps {
  /** The currently selected source. */
  source: NewInstanceSource;
  /** Called when another source is selected. */
  onSourceChange: (source: NewInstanceSource) => void;
  /** Prevents switching sources while a long task is running. */
  disabled?: boolean;
}

/** Segmented switch between creating an instance and importing one. */
export function NewInstanceSourceList({
  source,
  onSourceChange,
  disabled = false,
}: NewInstanceSourceListProps) {
  return (
    <SegmentedControl<NewInstanceSource>
      value={source}
      onValueChange={onSourceChange}
      ariaLabel="Instance source"
      disabled={disabled}
      className="self-start"
      options={[
        { value: "scratch", label: "From scratch" },
        { value: "import", label: "Import" },
      ]}
    />
  );
}
