import {
  githubAction,
  renderNavbarActions,
} from 'gtfs-zone-web-common/ui/navbar-actions';
import { ThemeController } from 'gtfs-zone-web-common/ui/theme-controller';

new ThemeController().initialize();
renderNavbarActions(document.getElementById('navbar-actions')!, [
  githubAction('gtfs-zone-stations'),
]);
document.getElementById('app-version')!.textContent = `v${__APP_VERSION__}`;
