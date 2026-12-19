// Source switch for the new-instance page: start from scratch or import an
// existing pack/archive. Only sources supported by the backend are offered.

import RubberSegment from "@/components/reactbits/RubberSegment";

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
    /* React Bits RubberSegment: the scratch/import source switch. */
    <RubberSegment
      value={source}
      onChange={(value) => onSourceChange(value as NewInstanceSource)}
      aria-label="Instance source"
      disabled={disabled}
      size="md"
      radius={10}
      className="self-start"
      items={[
        { value: "scratch", label: "From scratch" },
        { value: "import", label: "Import" },
      ]}
    />
  );
}
