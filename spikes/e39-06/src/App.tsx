import { useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu';
import { Heading } from '@astryxdesign/core/Heading';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { HmrTarget } from './HmrTarget';
import { Probe } from './Probe';

type Mode = 'system' | 'light' | 'dark';

function readMode(): Mode {
  const m = new URLSearchParams(window.location.search).get('mode');
  return m === 'light' || m === 'dark' ? m : 'system';
}

export function App() {
  const [mode, setMode] = useState<Mode>(readMode);
  return (
    <Theme theme={neutralTheme} mode={mode}>
      <AppBody mode={mode} setMode={setMode} />
    </Theme>
  );
}

export function AppBody({ mode, setMode }: { mode: Mode; setMode: (m: Mode) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  return (
    <main className="p-6 flex flex-col gap-4" data-testid="main">
      <Heading level={1}>日本語の見出し（システムフォント）</Heading>
      <Probe />
      <HmrTarget />
      <div className="flex gap-2">
        <Button label="ライト" variant="secondary" clickAction={() => setMode('light')} />
        <Button label="ダーク" variant="secondary" clickAction={() => setMode('dark')} />
        <Button label="システム" variant="secondary" clickAction={() => setMode('system')} />
        <span data-testid="mode">{mode}</span>
      </div>
      <TextInput label="名前" value={text} changeAction={(v) => setText(v)} placeholder="日本語を入力" />
      <span data-testid="echo">{text}</span>
      <Button label="ダイアログを開く" clickAction={() => setOpen(true)} />
      <DropdownMenu
        presentation="popover"
        button={{ label: 'メニュー' }}
        items={[{ label: '項目A', onClick: () => undefined }, { label: '項目B', onClick: () => undefined }]}
      />
      <Dialog isOpen={open} onOpenChange={setOpen} purpose="info">
        <DialogHeader title="確認" onOpenChange={setOpen} />
        <p data-testid="dialog-body" className="p-4">ダイアログの本文です。</p>
      </Dialog>
    </main>
  );
}
