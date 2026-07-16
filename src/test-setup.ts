import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as typeof HTMLCanvasElement.prototype.getContext
