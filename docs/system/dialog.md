<!-- draft: component-docs, sourced from src/components/ui/dialog.tsx and call sites -->
# Dialog (parts: Dialog, DialogTrigger, DialogClose, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription, DialogOverlay)

## Description

Modal surface for focused tasks (agent configuration, entrant editing, export choice) with focus trapping and overlay.

Import: `import { Dialog, DialogContent, ... } from '@/components/ui/dialog'` · client component · source `src/components/ui/dialog.tsx` · Radix Dialog based.

### Parts

`DialogOverlay` (dim + blur), `DialogContent` (panel, close button), `DialogHeader`, `DialogFooter`, `DialogTitle`, `DialogDescription`. Use parts together; Content includes Overlay and close button by default.

## Examples

Simplified from `src/components/arena/AgentConfigDialog.tsx`:

```tsx
<Dialog open={open} onOpenChange={onOpenChange}>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>White agent</DialogTitle>
      <DialogDescription>Model, endpoint and limits for the White agent.</DialogDescription>
    </DialogHeader>
    {/* form fields */}
    <DialogFooter>
      <Button variant="outline" onClick={cancel}>Cancel</Button>
      <Button onClick={save}>Save configuration</Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
```

### Example files

| File | Covers | Caption |
|---|---|---|
| `src/components/arena/AgentConfigDialog.tsx` | full form, footer actions | Agent configuration |
| `src/components/tournament/EntrantDialog.tsx` | form variant | Roster entrant editing |
| `src/components/history/HistoryView.tsx` | option list content | Export format picker |

## Variants

None. Width via `className` on DialogContent (`max-w-*`); documented call sites set `max-w-lg` default or wider for forms.

## States

- open: overlay fades in (overlay preset), panel enters with dialog preset (opacity + 4px rise + 0.97→1 scale, settle easing).
- closed via Escape, overlay click, close button, or Cancel: focus returns to the triggering control (Radix behaviour).
- The built-in close button has `aria-label="Close dialog"`.

## Props

| Part | Prop | Type | Default | When to change |
|---|---|---|---|---|
| DialogContent | `showCloseButton` | `boolean` | `true` | Hide only when footer owns dismissal and a mis-click loses data (none in product today) |
| DialogContent | `className` | `string` | — | Width/scroll constraints |
| Dialog | `open`, `onOpenChange` | Radix | — | Controlled visibility (all call sites) |

## Usage

### When to use

- Focused editing that must finish or cancel (agent config, entrant, export choice). Evidence: AgentConfigDialog, EntrantDialog, HistoryView export.

### When not to use

- Non-blocking detail: use inline panels instead, because Dialog traps focus and dims the page.
- Confirmation of destructive actions with data loss risk: add explicit confirm copy in footer (History delete uses inline confirm pattern, not Dialog).

### Rules

- `rule/dialog-title-description`: Always pair DialogTitle with DialogDescription, because Radix/screen readers need both and the description carries the job. Evidence: all three dialog call sites. Check: review.
  - Don't: `<DialogContent><form>…`
  - Do: `<DialogHeader><DialogTitle>…</DialogTitle><DialogDescription>…</DialogDescription></DialogHeader>`
- `rule/dialog-focus-return`: After close, focus must land on the trigger; verify by keyboard in ui-review probes. Evidence: Radix default; trigger buttons in AgentConfigCard. Check: manual Tab walk.

### Content

Title: object + noun ("White agent"). Description: one sentence naming what will be saved. Footer buttons: Cancel (outline) left, commit (default) right.

### Anti-slop

Not applicable: matches call sites.

### Limits

Content scrolls internally (`max-h-[calc(100dvh-2rem)] overflow-y-auto`). NEEDS REVIEW (not measured): 320×568 short viewport with the agent form — captured in ui-review.

## Accessibility

Radix Dialog: role="dialog", aria-modal, focus trap, Escape to close, focus return. Title wired via Radix. Close button labelled.

## Tokens

- Colour: `--card/--card-foreground`, `--border`, `--overlay`, `--muted-foreground`, `--ring`.
- Elevation: `--shadow-lg`.
- Radius: `--radius-md`.
- Motion: `--duration-overlay`, `--duration-enter`, `--ease-settle`.

## Related

- `SelectContent`: non-modal popover; no focus trap.
- Sheet (custom): none in product; dialogs are the modal pattern.

Sources: `src/components/ui/dialog.tsx`; call sites AgentConfigDialog.tsx, EntrantDialog.tsx, HistoryView.tsx.
Conflicts: none.
Guessed at: exit animation is not separately animated (enter-only presets); documented as-is.
