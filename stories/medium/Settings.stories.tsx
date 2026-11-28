import type { Meta, StoryObj } from '@storybook/react-vite'
import { useRef, useState, type ComponentProps } from 'react'
import { Settings } from '../../src/components/Settings'
import { UpdatePrompt, type AppUpdateCheckResult } from '../../src/components/OfflineUpdates'
import type { AppStorageSnapshot } from '../../src/sudoku/app-storage'
import { settingArgs, SettingsExample } from '../support/settings-example'
import { PreviewRouter } from '../support/frames'

const meta = {
  title: 'Medium/Settings/Settings dialog',
  component: Settings,
  tags: ['!autodocs'],
  args: settingArgs,
  render: (args) => <SettingsExample {...args} />,
  decorators: [(Story) => <PreviewRouter><Story /></PreviewRouter>],
} satisfies Meta<typeof Settings>
export default meta
type Story = StoryObj<typeof meta>

function openSection(name: string): Story['play'] {
  return async ({ canvas, userEvent }) => {
    await canvas.findByRole('dialog')
    const tab = canvas.queryByRole('tab', { name })
    await userEvent.click(tab ?? canvas.getByRole('button', { name: new RegExp(`^${name}`) }))
  }
}

export const LookAndFeel: Story = {}
export const InputControls: Story = { play: openSection('Input controls') }
export const Highlighting: Story = { play: openSection('Highlighting') }
export const SolvingStyle: Story = { play: openSection('Solving style') }
export const SolvingWhileDrafting: Story = { args: { draft: true }, play: openSection('Solving style') }
export const Hints: Story = { play: openSection('Hints') }
export const AppAndStorage: Story = { args: { section: 'app-storage' }, render: (args) => <StorageExample {...args} /> }
export const AvailableUpdate: Story = {
  args: { section: 'app-storage' },
  render: (args) => <AvailableUpdateExample {...args} />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Check for updates' }))
    await canvas.findByText('A newer version is ready. Reload the app to use it.')
    await userEvent.click(canvas.getByRole('button', { name: 'Close dialog' }))
    await canvas.findByRole('dialog', { name: 'App update ready' })
  },
}

function StorageExample(args: ComponentProps<typeof Settings>) {
  const mockStorage = useRef<AppStorageSnapshot>({ usage: 2_750_000, quota: 1_000_000_000, offlineFileCount: 28 })
  const getAppStorage = async () => ({ ...mockStorage.current })
  const clearOfflineFiles = async () => {
    mockStorage.current = { ...mockStorage.current, usage: Math.max(0, (mockStorage.current.usage ?? 0) - 1_100_000), offlineFileCount: 0 }
  }
  return <SettingsExample {...args} getAppStorage={getAppStorage} clearOfflineFiles={clearOfflineFiles} />
}

function AvailableUpdateExample(args: ComponentProps<typeof Settings>) {
  const [available, setAvailable] = useState(false)
  const [updating, setUpdating] = useState(false)

  async function checkForAppUpdate(): Promise<AppUpdateCheckResult> {
    setAvailable(true)
    return 'available'
  }

  return <>
    <SettingsExample {...args} checkForAppUpdate={checkForAppUpdate} />
    {available && <UpdatePrompt updating={updating} onDismiss={() => setAvailable(false)} onUpdate={() => setUpdating(true)} />}
  </>
}
