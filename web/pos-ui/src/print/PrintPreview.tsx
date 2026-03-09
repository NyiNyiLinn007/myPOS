import type { ReceiptTemplate, SaleReceipt } from '../app/types';
import { renderFullReceipt, renderThermalReceipt } from './receipt-templates';

interface PrintPreviewProps {
  onTemplateChange: (template: ReceiptTemplate) => void;
  receipt: SaleReceipt | null;
  template: ReceiptTemplate;
}

export const PrintPreview = ({
  onTemplateChange,
  receipt,
  template
}: PrintPreviewProps) => {
  if (!receipt) {
    return (
      <section className="receipt-card empty-state" aria-label="Receipt preview">
        <h3>Receipt Preview</h3>
        <p>Finish or queue a sale to preview thermal and full-page print layouts.</p>
      </section>
    );
  }

  return (
    <section className="receipt-card" aria-label="Receipt preview">
      <div className="receipt-header">
        <div>
          <h3>Receipt Preview</h3>
          <p>{receipt.orderNumber}</p>
        </div>
        <div className="segmented-control" role="tablist" aria-label="Receipt template">
          <button
            className={template === 'thermal' ? 'is-active' : ''}
            onClick={() => onTemplateChange('thermal')}
            type="button"
          >
            Thermal
          </button>
          <button
            className={template === 'full' ? 'is-active' : ''}
            onClick={() => onTemplateChange('full')}
            type="button"
          >
            Full
          </button>
        </div>
      </div>

      {template === 'thermal' ? (
        <pre className="receipt-thermal">{renderThermalReceipt(receipt)}</pre>
      ) : (
        <pre className="receipt-full">{renderFullReceipt(receipt)}</pre>
      )}
    </section>
  );
};
