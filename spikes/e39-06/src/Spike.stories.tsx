import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { AppBody } from './App';

// Story titles must not contain the vendor name (ADR-032 DEC 9).
const meta = {
  title: 'Spike/AppBody',
  component: AppBody,
} satisfies Meta<typeof AppBody>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { mode: 'system', setMode: () => undefined },
  render: function Render() {
    const [mode, setMode] = useState<'system' | 'light' | 'dark'>('system');
    return <AppBody mode={mode} setMode={setMode} />;
  },
};
