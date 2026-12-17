// public/js/tenant-zep-ui-bootstrap.js — early ZEP UI init on tenant page
import { initTenantZepUiAdapter } from './tenant-zep-ui-adapter.js';

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initTenantZepUiAdapter());
} else {
    initTenantZepUiAdapter();
}