<script lang="ts">
  /**
   * Programs on a board (section "programs"): the predefined actions of a device,
   * each one with a short summary. A tap opens it for changing – name, how
   * (mode), how strong (power), how often (passes) and, where offered, which
   * rooms – and "Speichern" sends POST /api/board/<id>/action { item, action:
   * "program", program: { id, name, mode, power, passes, rooms? } }; changed ones
   * can go back to the house's setup ({ reset: id }). Lists and words come from
   * the house service; nothing of the house is in this code. Loaded only where a
   * board has such a section (first-page budget).
   */
  import type { BoardPrograms } from '../model/board';
  import { i18n } from '../i18n/index.svelte';

  let { board, progs, onchanged }: { board: string; progs: BoardPrograms; onchanged: () => void } =
    $props();

  const TEXT = {
    de: {
      name: 'Name',
      mode: 'Wie putzen',
      power: 'Saugstärke',
      passes: 'Durchgänge',
      rooms: 'Räume',
      save: 'Speichern',
      cancel: 'Abbrechen',
      reset: 'Grundeinstellung',
      saving: 'Speichert …',
      changed: 'geändert',
      noRoom: 'Mindestens einen Raum wählen.',
      noMode: 'Wie putzen wählen.',
      failed: 'Nicht gespeichert – bitte noch einmal.',
      edit: (n: string) => `${n} ändern`,
    },
    en: {
      name: 'Name',
      mode: 'How to clean',
      power: 'Suction',
      passes: 'Passes',
      rooms: 'Rooms',
      save: 'Save',
      cancel: 'Cancel',
      reset: 'Back to setup',
      saving: 'Saving …',
      changed: 'changed',
      noRoom: 'Pick at least one room.',
      noMode: 'Pick how to clean.',
      failed: 'Not saved – please try again.',
      edit: (n: string) => `Change ${n}`,
    },
  };
  const tx = $derived(TEXT[i18n.locale === 'de' ? 'de' : 'en']);

  type Program = BoardPrograms['programs'][number];
  let open = $state<string | null>(null);
  let name = $state('');
  let mode = $state<string | null>(null);
  let power = $state('');
  let passes = $state(1);
  let rooms = $state<string[]>([]);
  let busy = $state(false);
  let msg = $state<{ text: string; bad: boolean } | null>(null);

  const current = $derived(progs.programs.find((p) => p.id === open) ?? null);
  const allRooms = $derived(rooms.length === progs.rooms.length);
  /** a program over all rooms cleans the whole map once: no passes then */
  const showPasses = $derived(progs.passes > 1 && !(current?.all && allRooms));
  const problem = $derived(!mode ? tx.noMode : current?.rooms && !rooms.length ? tx.noRoom : null);
  const canSave = $derived(!busy && !!name.trim() && !problem);

  function edit(p: Program) {
    msg = null;
    if (open === p.id) {
      open = null;
      return;
    }
    open = p.id;
    name = p.name;
    mode = p.mode;
    power = p.power;
    passes = p.passes;
    rooms = [...(p.rooms ?? [])];
  }

  function toggleRoom(v: string) {
    rooms = rooms.includes(v) ? rooms.filter((r) => r !== v) : [...rooms, v];
  }

  async function send(program: Record<string, unknown>) {
    busy = true;
    msg = null;
    try {
      const r = await fetch(`/api/board/${board}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item: progs.id, action: 'program', program }),
        signal: AbortSignal.timeout(20_000),
      });
      const b = (await r.json().catch(() => null)) as { ok?: boolean; text?: string } | null;
      const ok = r.ok && b?.ok !== false;
      msg = { text: b?.text || (ok ? '' : tx.failed), bad: !ok };
      if (ok) {
        open = null;
        onchanged();
      }
    } catch {
      msg = { text: tx.failed, bad: true };
    } finally {
      busy = false;
    }
  }

  function save() {
    if (!current || !canSave) return;
    void send({
      id: current.id,
      name: name.trim(),
      mode,
      power,
      passes: showPasses ? passes : 1,
      ...(current.rooms
        ? { rooms: progs.rooms.map((r) => r.value).filter((v) => rooms.includes(v)) }
        : {}),
    });
  }
</script>

<div class="progs">
  {#each progs.programs as p (p.id)}
    <div class="prog" class:open={open === p.id}>
      <button
        type="button"
        class="row"
        aria-expanded={open === p.id}
        aria-label={tx.edit(p.name)}
        onclick={() => edit(p)}
      >
        <span class="label"
          >{p.name}{#if p.changed}<span class="tag">{tx.changed}</span>{/if}</span
        >
        <span class="sub">{p.summary}</span>
      </button>

      {#if open === p.id}
        <form
          class="form"
          onsubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label class="field">
            <span>{tx.name}</span>
            <input bind:value={name} maxlength="24" autocomplete="off" />
          </label>

          <fieldset>
            <legend>{tx.mode}</legend>
            <div class="chips" role="radiogroup">
              {#each progs.modes as m (m.value)}
                <button
                  type="button"
                  role="radio"
                  aria-checked={mode === m.value}
                  class:on={mode === m.value}
                  onclick={() => (mode = m.value)}>{m.label}</button
                >
              {/each}
            </div>
          </fieldset>

          <fieldset>
            <legend>{tx.power}</legend>
            <div class="chips" role="radiogroup">
              {#each progs.powers as m (m.value)}
                <button
                  type="button"
                  role="radio"
                  aria-checked={power === m.value}
                  class:on={power === m.value}
                  onclick={() => (power = m.value)}>{m.label}</button
                >
              {/each}
            </div>
          </fieldset>

          {#if showPasses}
            <fieldset>
              <legend>{tx.passes}</legend>
              <div class="chips narrow" role="radiogroup">
                {#each Array.from({ length: progs.passes }, (_, i) => i + 1) as n (n)}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={passes === n}
                    class:on={passes === n}
                    onclick={() => (passes = n)}>{n}×</button
                  >
                {/each}
              </div>
            </fieldset>
          {/if}

          {#if p.rooms}
            <fieldset>
              <legend>{tx.rooms}</legend>
              <div class="chips">
                {#each progs.rooms as r (r.value)}
                  <button
                    type="button"
                    aria-pressed={rooms.includes(r.value)}
                    class:on={rooms.includes(r.value)}
                    onclick={() => toggleRoom(r.value)}>{r.label}</button
                  >
                {/each}
              </div>
            </fieldset>
          {/if}

          {#if problem}<p class="msg bad">{problem}</p>{/if}
          <div class="buttons">
            <button type="submit" class="primary" disabled={!canSave}
              >{busy ? tx.saving : tx.save}</button
            >
            <button type="button" class="ghost" onclick={() => (open = null)}>{tx.cancel}</button>
            {#if p.changed}
              <button
                type="button"
                class="ghost"
                disabled={busy}
                onclick={() => void send({ reset: p.id })}>{tx.reset}</button
              >
            {/if}
          </div>
        </form>
      {/if}
    </div>
  {/each}
  {#if msg?.text}<p class="msg" class:bad={msg.bad} role="status">{msg.text}</p>{/if}
</div>

<style>
  .progs {
    display: grid;
    gap: 8px;
  }
  .prog {
    display: grid;
    gap: 8px;
  }
  .row {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    width: 100%;
    min-height: 56px;
    padding: 10px 12px;
    border: 1.5px solid var(--line);
    border-radius: 14px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .open .row {
    border-color: var(--battery);
    background: color-mix(in srgb, var(--battery) 12%, var(--surface));
  }
  .label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
  }
  .tag {
    padding: 1px 8px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--battery) 18%, var(--surface));
    font-size: 0.75rem;
    font-weight: 600;
  }
  .sub {
    font-size: 0.85rem;
    color: var(--muted);
  }
  .form {
    display: grid;
    gap: 12px;
    padding: 12px;
    border-radius: 14px;
    background: var(--surface-2, var(--surface));
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .field {
    display: grid;
    gap: 4px;
  }
  .field span,
  legend {
    font-size: var(--small, 0.8rem);
    color: var(--muted);
  }
  fieldset {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
  }
  legend {
    padding: 0 0 6px;
  }
  input {
    min-height: 44px;
    padding: 0 12px;
    border-radius: 12px;
    border: 1.5px solid var(--line);
    background: var(--surface);
    color: var(--text);
    font: inherit;
  }
  .chips {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 6px;
  }
  .chips.narrow {
    grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
  }
  .chips button {
    min-height: 44px;
    padding: 6px 10px;
    border: 1.5px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 0.9rem;
    line-height: 1.2;
    cursor: pointer;
  }
  .chips button.on {
    border-color: var(--battery);
    background: color-mix(in srgb, var(--battery) 16%, var(--surface));
    font-weight: 600;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .buttons button {
    min-height: 44px;
    padding: 0 18px;
    border-radius: 22px;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .primary {
    border: 0;
    background: var(--battery);
    color: var(--surface);
  }
  .primary:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .ghost {
    border: 1.5px solid var(--line);
    background: var(--surface);
    color: var(--text);
  }
  .msg {
    margin: 0;
  }
  .msg.bad {
    color: var(--act, #c0392b);
  }
</style>
