import { LayerPanel } from './LayerPanel';
import { PropertiesPanel } from './PropertiesPanel';
import { QuantityPanel } from './QuantityPanel';
import { UnderlayPanel } from './UnderlayPanel';

/** 右側：レイヤー・図形情報・数量計算 */
export const RightPanel = () => (
  <aside className="right-panel">
    <LayerPanel />
    <UnderlayPanel />
    <PropertiesPanel />
    <QuantityPanel />
  </aside>
);
