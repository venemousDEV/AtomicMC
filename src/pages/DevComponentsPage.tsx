// Development-only gallery for checking every shared component visually.
// It is mounted only when `import.meta.env.DEV` is true (see App.tsx) and is
// never linked from the sidebar.

import { useEffect, useState } from "react"
import { Info, LoaderCircle, Play, Plus, Trash2, X } from "lucide-react"
import { toast } from "@/components/ui/toaster";

import { EmptyState } from "@/components/EmptyState"
import { ErrorState } from "@/components/ErrorState"
import { LoadingSkeleton } from "@/components/LoadingSkeleton"
import { PageHeader } from "@/components/PageHeader"
import { SettingsSection } from "@/components/SettingsSection"
import { SlideOver } from "@/components/SlideOver"
import { StatusBadge } from "@/components/StatusBadge"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import BorderGlow from "@/components/reactbits/BorderGlow"
import CircularGallery from "@/components/reactbits/CircularGallery"
import DotGrid from "@/components/reactbits/DotGrid"
import ElasticSlider from "@/components/reactbits/ElasticSlider"
import GlareHover from "@/components/reactbits/GlareHover"
import GooeyNav from "@/components/reactbits/GooeyNav"
import StarBorder from "@/components/reactbits/StarBorder"
import { applyReducedMotion, isReducedMotion, subscribeReducedMotion } from "@/lib/motion"
import { applyTheme, getResolvedTheme, subscribeTheme, type ResolvedTheme } from "@/lib/theme"

/** Shows every shared component and its states for visual review. */
export default function DevComponentsPage() {
  const [theme, setTheme] = useState<ResolvedTheme>(() => getResolvedTheme())
  const [dialogOpen, setDialogOpen] = useState(false)
  const [alertOpen, setAlertOpen] = useState(false)
  const [slideOpen, setSlideOpen] = useState(false)
  const [tab, setTab] = useState("overview")
  const [version, setVersion] = useState("1.21.4")
  const [checked, setChecked] = useState<boolean | "indeterminate">(true)
  const [enabled, setEnabled] = useState(true)
  const [memory, setMemory] = useState(4096)
  // React Bits gallery state.
  const [gooeyIndex, setGooeyIndex] = useState(0)

  // Motion state: which motion is active, a progress value to replay and the
  // docked panel used to check the panel motion.
  const [reducedMotion, setReducedMotion] = useState(() => isReducedMotion())
  const [demoProgress, setDemoProgress] = useState(0)
  const [dockState, setDockState] = useState<"closed" | "open" | "closing">("closed")

  // Keep the gallery's own theme buttons in sync when the sidebar changes theme.
  useEffect(
    () => subscribeTheme((_mode, resolvedTheme) => setTheme(resolvedTheme)),
    []
  )

  // Follow the motion preference, also when it changes outside the gallery.
  useEffect(() => subscribeReducedMotion((next) => setReducedMotion(next)), [])

  function changeTheme(next: ResolvedTheme) {
    applyTheme(next)
    setTheme(next)
  }

  /** Turns reduced motion on or off for this session. */
  function changeReducedMotion(next: boolean) {
    setReducedMotion(next)
    applyReducedMotion(next)
  }

  /** Plays the progress fill again so the 120ms scaleX change is visible. */
  function replayProgress() {
    setDemoProgress(0)
    window.setTimeout(() => setDemoProgress(40), 300)
    window.setTimeout(() => setDemoProgress(100), 900)
  }

  /** Closes the docked panel and removes it after its 150ms exit. */
  function closeDock() {
    setDockState("closing")
    window.setTimeout(() => setDockState("closed"), 150)
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Component gallery"
        subtitle="Development only. Switch theme here or in the sidebar."
        actions={
          <>
            <Button
              size="sm"
              variant={theme === "light" ? "default" : "secondary"}
              onClick={() => changeTheme("light")}
            >
              Light
            </Button>
            <Button
              size="sm"
              variant={theme === "dark" ? "default" : "secondary"}
              onClick={() => changeTheme("dark")}
            >
              Dark
            </Button>
          </>
        }
      />

      <SettingsSection
        title="Buttons"
        description="Primary, secondary, destructive, ghost and icon; normal, disabled and busy."
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button>Play</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="destructive">Delete</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="link">Link</Button>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Add instance">
                <Plus />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Add instance</TooltipContent>
          </Tooltip>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled>Disabled</Button>
          <Button variant="secondary" disabled>
            Disabled
          </Button>
          <Button variant="destructive" disabled>
            Disabled
          </Button>
          <Button variant="ghost" disabled>
            Disabled
          </Button>
          <Button disabled>
            <LoaderCircle className="animate-spin" />
            Installing
          </Button>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Form controls"
        description="Control-border inputs, invalid states, selects, checkboxes, switches and sliders."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dev-name">Instance name</Label>
            <Input id="dev-name" placeholder="My Fabric world" />
            <p className="text-meta text-muted-foreground">
              Shown in the instance list.
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dev-invalid">Invalid field</Label>
            <Input id="dev-invalid" aria-invalid defaultValue="AB" />
            <p className="text-meta text-danger">
              Use 3 to 16 letters, digits or underscores.
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dev-disabled">Disabled</Label>
            <Input id="dev-disabled" disabled defaultValue="Cannot edit" />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dev-version">Minecraft version</Label>
            <Select value={version} onValueChange={setVersion}>
              <SelectTrigger id="dev-version">
                <SelectValue placeholder="Choose a version" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1.21.4">1.21.4</SelectItem>
                <SelectItem value="1.20.6">1.20.6</SelectItem>
                <SelectItem value="1.8.9">1.8.9</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="dev-notes">Notes</Label>
          <Textarea id="dev-notes" placeholder="Optional notes for this instance" />
          <Textarea aria-invalid placeholder="Invalid textarea" />
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <label className="flex items-center gap-2 text-secondary">
            <Checkbox
              checked={checked}
              onCheckedChange={setChecked}
              aria-label="Enable snapshots"
            />
            Enable snapshots
          </label>
          <label className="flex items-center gap-2 text-secondary">
            <Checkbox disabled aria-label="Disabled checkbox" />
            Disabled
          </label>
          <label className="flex items-center gap-2 text-secondary">
            <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Auto Java" />
            Auto Java
          </label>
          <label className="flex items-center gap-2 text-secondary">
            <Switch disabled aria-label="Disabled switch" />
            Disabled
          </label>
        </div>

        <div className="flex max-w-md flex-col gap-2">
          <div className="flex items-center justify-between text-secondary">
            <span>Memory</span>
            <span className="font-mono tabular-nums">{memory} MB</span>
          </div>
          <Slider
            value={[memory]}
            onValueChange={([value]) => setMemory(value ?? 0)}
            min={1024}
            max={8192}
            step={512}
          />
          <Slider disabled defaultValue={[2048]} min={1024} max={8192} step={512} />
        </div>
      </SettingsSection>

      <SettingsSection
        title="Tabs and badges"
        description="Segmented tabs, generic badges and the active/running status pill."
      >
        <Tabs value={tab} onValueChange={setTab} className="w-full max-w-md">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="mods">Mods</TabsTrigger>
            <TabsTrigger value="logs">Logs</TabsTrigger>
          </TabsList>
          <TabsContent value="overview" className="text-secondary text-muted-foreground">
            Overview panel
          </TabsContent>
          <TabsContent value="mods" className="text-secondary text-muted-foreground">
            Mods panel
          </TabsContent>
          <TabsContent value="logs" className="text-secondary text-muted-foreground">
            Logs panel
          </TabsContent>
        </Tabs>

        <div className="flex flex-wrap items-center gap-2">
          <Badge>Default</Badge>
          <Badge variant="secondary">Secondary</Badge>
          <Badge variant="outline">Outline</Badge>
          <Badge variant="destructive">Destructive</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status="active" />
          <StatusBadge status="running" />
          <StatusBadge status="inactive" />
          <StatusBadge status="error" />
        </div>
      </SettingsSection>

      <SettingsSection
        title="Progress"
        description="8px pill track with the indicator fill at 0, 40 and 100 percent."
      >
        <div className="flex max-w-xl flex-col gap-3">
          <Progress value={0} aria-label="Progress at 0 percent" />
          <Progress value={40} aria-label="Progress at 40 percent" />
          <Progress value={100} aria-label="Progress at 100 percent" />
        </div>
      </SettingsSection>

      <SettingsSection title="Overlays" description="Dialog, alert dialog, slide-over, menu and tooltip.">
        <div className="flex flex-wrap items-center gap-2">
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button variant="secondary">Open dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Rename instance</DialogTitle>
                <DialogDescription>
                  Choose a name that you will recognize in the instance list.
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="dev-dialog-name">Name</Label>
                <Input id="dev-dialog-name" defaultValue="My Fabric world" autoFocus />
              </div>
              <DialogFooter>
                <Button variant="secondary" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button
                  onClick={() => {
                    setDialogOpen(false)
                    toast.success("Instance renamed")
                  }}
                >
                  Save
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <AlertDialog open={alertOpen} onOpenChange={setAlertOpen}>
            <AlertDialogTrigger asChild>
              <Button variant="secondary">Open confirmation</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete instance &lsquo;My Fabric&rsquo;?</AlertDialogTitle>
                <AlertDialogDescription>
                  This removes the instance folder, including saves and mods. This cannot be
                  undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => {
                    setAlertOpen(false)
                    toast.success("Instance deleted")
                  }}
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <Button variant="secondary" onClick={() => setSlideOpen(true)}>
            Open slide-over
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary">Open menu</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              <DropdownMenuLabel>Instance</DropdownMenuLabel>
              <DropdownMenuItem>
                <Play />
                Play
              </DropdownMenuItem>
              <DropdownMenuItem disabled>
                <Plus />
                Update
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">
                <Trash2 />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="About this control">
                <Info />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Opens the instance folder</TooltipContent>
          </Tooltip>
        </div>
      </SettingsSection>

      <SettingsSection title="Toasts" description="Success, info and error messages, bottom-right.">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => toast.success("Instance installed")}>
            Success toast
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => toast("Java 21 was detected")}
          >
            Info toast
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => toast.error("Could not reach Mojang")}
          >
            Error toast
          </Button>
        </div>
      </SettingsSection>

      <SettingsSection title="Loading" description="Card grid and list-row skeletons.">
        <LoadingSkeleton variant="cards" count={3} />
        <LoadingSkeleton variant="rows" count={3} />
      </SettingsSection>

      <SettingsSection
        title="Motion"
        description="State changes, surfaces, page fade and loading motion. The note shows which motion is active."
      >
        <p className="text-meta text-muted-foreground">
          {reducedMotion
            ? "Reduced motion is active: every duration is 0ms, surfaces turn solid and skeletons stand still. Spinners keep turning."
            : "Full motion is active: state changes 120ms, surfaces 200ms in and 120ms out, page fade 150ms, skeleton pulse 1.5s, spinner 800ms."}
        </p>

        <label className="flex items-center gap-2 text-secondary">
          <Switch
            checked={reducedMotion}
            onCheckedChange={changeReducedMotion}
            aria-label="Reduce animations"
          />
          Reduce animations
        </label>

        <p className="text-meta text-muted-foreground">
          Hover the buttons, inputs and rows above: only color, background, border, opacity and
          transform change, over 120ms. Open the overlays and a toast further up to see the
          surfaces. Opening another page in the sidebar fades the main area in over 150ms.
        </p>

        <div className="flex max-w-xl flex-col gap-3">
          <p className="text-meta text-muted-foreground">
            Progress fills grow with scaleX (120ms, linear), never with the width.
          </p>
          <Progress value={demoProgress} aria-label="Motion demo progress" />
          <Button size="sm" variant="secondary" onClick={replayProgress}>
            Replay progress
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <LoaderCircle className="size-4 animate-spin" />
          <p className="text-meta text-muted-foreground">
            Spinner: 800ms linear rotation. It keeps turning when animations are reduced.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-meta text-muted-foreground">
            Docked progress panel: enters 24px from the right in 200ms and leaves with opacity
            only in 120ms.
          </p>
          <Button size="sm" variant="secondary" onClick={() => setDockState("open")}>
            Show docked panel
          </Button>
        </div>
      </SettingsSection>

      {/* --- React Bits gallery (second wave) ------------------------------ */}
      <SettingsSection
        title="React Bits · GooeyNav"
        description="Gallery-only nav demo. The real top-level tabs (Add content) use PillNav instead."
      >
        <GooeyNav
          items={[
            { label: "Overview" },
            { label: "Mods" },
            { label: "Packs" },
            { label: "Worlds" },
          ]}
          activeIndex={gooeyIndex}
          onChange={(index) => setGooeyIndex(index)}
          particleCount={12}
        />
        <p className="text-meta text-muted-foreground">
          Selected: {["Overview", "Mods", "Packs", "Worlds"][gooeyIndex]}
        </p>
      </SettingsSection>

      <SettingsSection
        title="React Bits · BorderGlow"
        description="Gallery-only demos of wave 2 components. The real surfaces keep flat tokens."
      >
        <div className="flex flex-wrap items-start gap-6">
          <BorderGlow
            backgroundColor="var(--card)"
            borderRadius={12}
            edgeSensitivity={25}
            glowRadius={20}
            glowIntensity={0.5}
            fillOpacity={0.25}
            colors={["#a78bfa", "#f472b6", "#38bdf8"]}
            className="min-w-56"
          >
            <div className="flex min-h-28 items-center px-5 py-4 text-secondary text-foreground">
              Move the pointer toward the edge
            </div>
          </BorderGlow>

          <GlareHover
            width="240px"
            height="112px"
            background="var(--card)"
            borderColor="var(--border)"
            borderRadius="12px"
            glareColor="#ffffff"
            glareOpacity={0.25}
            glareSize={24}
            variant="streak"
            className="grid place-items-center border border-border text-secondary text-foreground"
          >
            Hover for a sheen
          </GlareHover>

          <StarBorder
            as="button"
            onClick={() => toast("StarBorder clicked")}
            radius={8}
            duration={3}
            thickness={1}
            glow={0.5}
            sparkle
            theme="dark"
          >
            StarBorder action
          </StarBorder>
        </div>
      </SettingsSection>

      <SettingsSection
        title="React Bits · ElasticSlider and DotGrid"
        description="Gallery-only alternates. Setup uses WakeSlider and its Java step uses ScrubField."
      >
        <div className="flex flex-wrap items-start gap-6">
          <ElasticSlider
            defaultValue={40}
            startingValue={0}
            maxValue={100}
            stepSize={5}
            isStepped
            ariaLabel="ElasticSlider demo"
            trackColor="var(--muted)"
            rangeColor="var(--primary)"
            iconColor="var(--foreground)"
            contentColor="var(--muted-foreground)"
            fillContentColor="var(--primary-foreground)"
            thumbColor="var(--card)"
            className="w-60"
          />
          <div className="relative h-56 w-full max-w-md overflow-hidden rounded-lg border border-border bg-card">
            <DotGrid
              dotSize={3}
              gap={22}
              baseColor="#52525b"
              activeColor="#a78bfa"
              proximity={120}
              glow={0.4}
              fade={0.25}
              className="h-full w-full"
            />
          </div>
        </div>
      </SettingsSection>

      <SettingsSection
        title="React Bits · CircularGallery"
        description="Gallery-only. A curved shelf of sample tiles; it holds still when animations are reduced and falls back to a flat row without WebGL."
      >
        <div className="h-[360px] w-full overflow-hidden rounded-lg border border-border bg-card">
          <CircularGallery
            textColor="var(--foreground)"
            className="h-full w-full"
          />
        </div>
      </SettingsSection>

      <SettingsSection title="Empty and error states" description="No illustration, one clear action.">
        <EmptyState
          title="No instances yet"
          description="Create an instance to start playing."
          action={{ label: "Create instance", onClick: () => toast("Create instance") }}
          secondaryAction={{ label: "Import pack", onClick: () => toast("Import pack") }}
        />
        <ErrorState
          message="Mojang could not be reached. Check your connection and try again."
          onRetry={() => toast.success("Retrying")}
        />
      </SettingsSection>

      <SlideOver
        open={slideOpen}
        onOpenChange={setSlideOpen}
        title="Instance settings"
        description="A right-side panel using the same surface and border rules as dialogs."
        footer={
          <>
            <Button variant="secondary" onClick={() => setSlideOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setSlideOpen(false)
                toast.success("Settings saved")
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dev-slide-name">Name</Label>
            <Input id="dev-slide-name" defaultValue="My Fabric world" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dev-slide-notes">Notes</Label>
            <Textarea id="dev-slide-notes" placeholder="Optional notes" />
          </div>
          <label className="flex items-center gap-2 text-secondary">
            <Switch defaultChecked aria-label="Auto Java in slide-over" />
            Auto Java
          </label>
        </div>
      </SlideOver>

      {/* Demo of the docked progress panel motion: 24px from the right. */}
      {dockState !== "closed" && (
        <div
          data-state={dockState === "open" ? "open" : "closed"}
          className="dock-panel fixed right-6 bottom-5 z-50 w-72 max-w-[calc(100vw-2.5rem)] rounded-lg border border-border bg-card p-4 text-foreground"
        >
          <div className="flex items-center justify-between">
            <p className="text-secondary font-medium text-foreground">Installing Minecraft</p>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button size="icon-xs" variant="ghost" aria-label="Close" onClick={closeDock}>
                  <X />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Close</TooltipContent>
            </Tooltip>
          </div>
          <div className="mt-3">
            <Progress value={demoProgress} aria-label="Docked panel progress" />
          </div>
        </div>
      )}
    </div>
  )
}
