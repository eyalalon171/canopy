import type { CanopyApi } from '../../shared/api';

declare global {
  interface Window {
    readonly canopy: CanopyApi;
  }
}
