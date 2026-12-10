import '../src/entry.css';
import type { Preview } from '@storybook/react-vite';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

// One root Theme per document. The Storybook preview is its own document (an iframe), so the
// decorator owns the root Theme there, the same way a generated app owns its own (ADR-043).
const preview: Preview = {
  globalTypes: {
    mode: {
      description: 'Astryx color mode',
      toolbar: { title: 'Mode', items: ['system', 'light', 'dark'] },
    },
  },
  initialGlobals: { mode: 'system' },
  decorators: [
    (Story, context) => {
      const m = context.globals.mode;
      const mode = m === 'light' || m === 'dark' ? m : 'system';
      return (
        <Theme theme={neutralTheme} mode={mode}>
          <Story />
        </Theme>
      );
    },
  ],
};

export default preview;
