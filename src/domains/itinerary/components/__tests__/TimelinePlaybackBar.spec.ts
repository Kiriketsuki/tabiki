import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TimelinePlaybackBar from '@/domains/itinerary/components/TimelinePlaybackBar.vue'

interface PlaybackBarProps {
  isPlaying: boolean
  speedLabel: string
  readout: string
  zoomLevelLabel: string
  zoomIndex: number
  zoomMaxIndex: number
  isPinned: boolean
}

const defaultProps: PlaybackBarProps = {
  isPlaying: false,
  speedLabel: '1x',
  readout: 'Day 1 - 9:00 AM',
  zoomLevelLabel: '2 days',
  zoomIndex: 1,
  zoomMaxIndex: 4,
  isPinned: false,
}

function mountBar(overrides: Partial<PlaybackBarProps> = {}) {
  return mount(TimelinePlaybackBar, {
    props: { ...defaultProps, ...overrides },
  })
}

describe('TimelinePlaybackBar', () => {
  it('emits zoom-change with the numeric index from the range input', async () => {
    const wrapper = mountBar()

    const rangeInput = wrapper.get('input[type="range"]')
    await rangeInput.setValue('3')

    expect(wrapper.emitted('zoom-change')?.[0]).toEqual([3])
  })

  it('shows aria-pressed true on the pin button when isPinned is true', () => {
    const wrapper = mountBar({ isPinned: true })

    const pinButton = wrapper.get('[aria-label="Pin timeline strip"]')
    expect(pinButton.attributes('aria-pressed')).toBe('true')
  })

  it('shows aria-pressed false on the pin button when isPinned is false', () => {
    const wrapper = mountBar({ isPinned: false })

    const pinButton = wrapper.get('[aria-label="Pin timeline strip"]')
    expect(pinButton.attributes('aria-pressed')).toBe('false')
  })

  it('toggles aria-label between Pause and Play based on isPlaying', () => {
    const playing = mountBar({ isPlaying: true })
    const paused = mountBar({ isPlaying: false })

    expect(
      playing.find('[aria-label="Pause playback"]').exists(),
    ).toBe(true)

    expect(
      paused.find('[aria-label="Play playback"]').exists(),
    ).toBe(true)
  })

  it('emits cycle-speed when the speed button is clicked', async () => {
    const wrapper = mountBar()

    await wrapper.get('[aria-label="Cycle playback speed"]').trigger('click')

    expect(wrapper.emitted('cycle-speed')).toHaveLength(1)
  })

  it('emits skip-back when the back button is clicked', async () => {
    const wrapper = mountBar()

    await wrapper.get('[aria-label="Skip backward"]').trigger('click')

    expect(wrapper.emitted('skip-back')).toHaveLength(1)
  })

  it('emits skip-forward when the next button is clicked', async () => {
    const wrapper = mountBar()

    await wrapper.get('[aria-label="Skip forward"]').trigger('click')

    expect(wrapper.emitted('skip-forward')).toHaveLength(1)
  })

  it('emits toggle-play when the play/pause button is clicked', async () => {
    const wrapper = mountBar()

    await wrapper.get('[aria-label="Play playback"]').trigger('click')

    expect(wrapper.emitted('toggle-play')).toHaveLength(1)
  })

  it('emits toggle-pin when the pin button is clicked', async () => {
    const wrapper = mountBar()

    await wrapper.get('[aria-label="Pin timeline strip"]').trigger('click')

    expect(wrapper.emitted('toggle-pin')).toHaveLength(1)
  })
})
