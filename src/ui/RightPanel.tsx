import { LayerPanel } from './LayerPanel';
import { PropertiesPanel } from './PropertiesPanel';
import { QuantityPanel } from './QuantityPanel';

/** 右側：レイヤー・図形情報・数量計算 */
export const RightPanel = () => (
  <aside className="right-panel">
    <LayerPanel />
    <PropertiesPanel />
    <QuantityPanel />
  </aside>
);
