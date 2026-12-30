import React, { useEffect, useRef, useState } from 'react';
import { Camera, Image as ImageIcon, RefreshCw, ScanLine, Trash2, AlertTriangle, CheckCircle2, Plus } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/FormControls';
import { apiClient } from '../../services/apiClient';
import { EXPENSE_CATEGORIES } from '../../data/mockData';
import type { ExpenseCategory } from '../../types/domain';

export interface ReceiptScanApply {
  title: string;
  amount: string;
  date: string;
  category: ExpenseCategory;
  tax: string;
  items: Array<{ name: string; quantity: string; unitPrice: string }>;
  warnings: string[];
  lowConfidence: boolean;
}

interface ReceiptScanDialogProps {
  open: boolean;
  onClose: () => void;
  onApply: (result: ReceiptScanApply) => void;
}

interface EditableItem {
  name: string;
  quantity: string;
  unitPrice: string;
}

const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
const MAX_FILE_SIZE = 5 * 1024 * 1024;

function toMoneyString(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return (Math.round(Number(value) * 100) / 100).toFixed(2);
}

export const ReceiptScanDialog: React.FC<ReceiptScanDialogProps> = ({ open, onClose, onApply }) => {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'scanning' | 'review' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [scanningMessage, setScanningMessage] = useState('Reading receipt...');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [lowConfidence, setLowConfidence] = useState(false);
  const [merchant, setMerchant] = useState('');
  const [date, setDate] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [tax, setTax] = useState('');
  const [items, setItems] = useState<EditableItem[]>([]);
  const [amountReconciles, setAmountReconciles] = useState<boolean | null>(null);

  const reset = () => {
    setFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setStatus('idle');
    setError(null);
    setWarnings([]);
    setLowConfidence(false);
    setMerchant('');
    setDate('');
    setTitle('');
    setAmount('');
    setCategory('food');
    setTax('');
    setItems([]);
    setAmountReconciles(null);
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (uploadInputRef.current) uploadInputRef.current.value = '';
  };

  useEffect(() => {
    if (open) reset();
    return () => {
      // Preview URL is revoked by reset/cleanup below.
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const handleClose = () => {
    if (status === 'scanning') return;
    reset();
    onClose();
  };

  const selectFile = (selected: File | null) => {
    if (!selected) return;
    if (!ACCEPTED_TYPES.includes(selected.type.toLowerCase())) {
      setError('Choose a PNG, JPEG or WebP image.');
      return;
    }
    if (selected.size > MAX_FILE_SIZE) {
      setError('This image is larger than 5MB. Choose a smaller image.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setError(null);
    setStatus('idle');
    setWarnings([]);
    setItems([]);
    setAmountReconciles(null);
  };

  const handleScan = async () => {
    if (!file || status === 'scanning') return;
    setStatus('scanning');
    setError(null);
    setScanningMessage('Uploading receipt image...');
    const progressTimer = window.setTimeout(() => setScanningMessage('Reading items, total and date...'), 900);
    try {
      const result = await apiClient.scanReceipt(file);
      const receipt = result.receipt;
      setMerchant(receipt.merchant ?? '');
      setDate(receipt.date ?? '');
      setTitle(receipt.merchant ? `${receipt.merchant} expense` : '');
      setAmount(toMoneyString(receipt.total));
      setTax(toMoneyString(receipt.tax));
      setCategory('food');
      setWarnings(Array.isArray(receipt.warnings) ? receipt.warnings : []);
      setLowConfidence(Boolean(receipt.lowConfidence));
      setAmountReconciles(receipt.amountReconciles ?? null);
      setItems(
        Array.isArray(receipt.items)
          ? receipt.items.map((item: any) => ({
            name: String(item.name ?? ''),
            quantity: String(item.quantity ?? 1),
            unitPrice: toMoneyString(item.unitPrice ?? item.price),
          }))
          : [],
      );
      setStatus('review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not scan this receipt. Try a clearer photo.');
      setStatus('error');
    } finally {
      window.clearTimeout(progressTimer);
    }
  };

  const handleApply = () => {
    onApply({
      title: title.trim(),
      amount: amount.trim(),
      date,
      category,
      tax: tax.trim(),
      items: items
        .filter((item) => item.name.trim() || item.unitPrice.trim())
        .map((item) => ({
          name: item.name.trim(),
          quantity: item.quantity.trim() || '1',
          unitPrice: item.unitPrice.trim(),
        })),
      warnings,
      lowConfidence,
    });
    reset();
    onClose();
  };

  const itemsTotal = items.reduce((sum, item) => {
    const qty = Number(item.quantity);
    const price = Number(item.unitPrice);
    if (!Number.isFinite(qty) || !Number.isFinite(price) || qty <= 0 || price < 0) return sum;
    return sum + qty * price;
  }, 0);

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Scan Receipt"
      description="Take or upload a photo. Review the extracted data before you create an expense."
      size="lg"
      footer={
        status === 'review' ? (
          <>
            <Button variant="tertiary" onClick={() => setStatus('idle')} disabled={!file}>
              Scan again
            </Button>
            <Button onClick={handleApply}>
              Apply to expense form
            </Button>
          </>
        ) : (
          <>
            <Button variant="tertiary" onClick={handleClose} disabled={status === 'scanning'}>
              Cancel
            </Button>
            <Button
              onClick={handleScan}
              loading={status === 'scanning'}
              disabled={!file || status === 'scanning'}
              leftIcon={<ScanLine className="h-4 w-4" />}
            >
              {status === 'scanning' ? 'Scanning...' : 'Scan receipt'}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {status !== 'review' && (
          <>
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              capture="environment"
              className="hidden"
              onChange={(e) => selectFile(e.target.files?.[0] ?? null)}
            />
            <input
              ref={uploadInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => selectFile(e.target.files?.[0] ?? null)}
            />

            {!previewUrl ? (
              <div className="rounded-xl border border-dashed border-outline-variant bg-surface-container-lowest p-6 text-center space-y-4">
                <div className="mx-auto h-12 w-12 rounded-full bg-accent-tint text-on-accent-tint flex items-center justify-center">
                  <Camera className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-body-md font-medium text-on-surface">Add a receipt photo</p>
                  <p className="text-body-sm text-on-surface-variant mt-1">
                    Use the camera on mobile, or upload a PNG, JPEG or WebP image up to 5MB.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 justify-center">
                  <Button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    leftIcon={<Camera className="h-4 w-4" />}
                  >
                    Take photo
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => uploadInputRef.current?.click()}
                    leftIcon={<ImageIcon className="h-4 w-4" />}
                  >
                    Upload image
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border border-outline-variant bg-surface-container-lowest overflow-hidden">
                  <img
                    src={previewUrl}
                    alt="Receipt preview"
                    className="max-h-[45vh] w-full object-contain bg-black/5"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-body-xs text-on-surface-variant truncate max-w-[60%]">
                    {file?.name} · {file ? (file.size / 1024).toFixed(0) : 0} KB
                  </p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        if (previewUrl) URL.revokeObjectURL(previewUrl);
                        setPreviewUrl(null);
                        setFile(null);
                        if (cameraInputRef.current) cameraInputRef.current.value = '';
                        if (uploadInputRef.current) uploadInputRef.current.value = '';
                      }}
                      leftIcon={<Trash2 className="h-4 w-4" />}
                      disabled={status === 'scanning'}
                    >
                      Remove
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => uploadInputRef.current?.click()}
                      leftIcon={<RefreshCw className="h-4 w-4" />}
                      disabled={status === 'scanning'}
                    >
                      Replace
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {status === 'scanning' && (
              <div className="rounded-lg bg-surface-container-low p-4 flex items-center gap-3" role="status" aria-live="polite">
                <span className="h-5 w-5 rounded-full border-2 border-accent border-t-transparent animate-spin shrink-0" />
                <div>
                  <p className="text-body-sm font-medium text-on-surface">{scanningMessage}</p>
                  <p className="text-body-xs text-on-surface-variant">The image is processed securely and is not saved.</p>
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-danger/40 bg-danger/5 p-3 flex items-start gap-2" role="alert">
                <AlertTriangle className="h-4 w-4 text-danger shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-body-sm text-danger">
                  <p className="font-medium">Could not scan the receipt</p>
                  <p>{error}</p>
                </div>
              </div>
            )}
          </>
        )}

        {status === 'review' && (
          <div className="space-y-4">
            <div className={`rounded-lg p-3 flex items-start gap-2 border ${lowConfidence ? 'border-warning/50 bg-warning/5' : 'border-success/40 bg-success/5'}`}>
              {lowConfidence ? (
                <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-success shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="text-body-sm">
                <p className="font-medium text-on-surface">
                  {lowConfidence ? 'Check every field carefully' : 'Receipt text read successfully'}
                </p>
                <p className="text-on-surface-variant">
                  OCR is a helper. Correct any field that is wrong. Nothing is saved until you create the expense.
                </p>
              </div>
            </div>

            {warnings.length > 0 && (
              <ul className="space-y-1 rounded-lg bg-surface-container-low p-3 text-body-xs text-on-surface-variant list-disc pl-6">
                {warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            )}

            {amountReconciles === false && (
              <p className="text-body-sm text-danger flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                Items do not add up to the receipt total. Fix the items or total before applying.
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Merchant name"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder="Not detected"
              />
              <Input
                label="Transaction date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>

            <Input
              label="Expense title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Dinner at The Black Pearl"
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Total amount (₹)"
                type="number"
                step="0.01"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Enter manually"
              />
              <Input
                label="Tax (₹)"
                type="number"
                step="0.01"
                min="0"
                value={tax}
                onChange={(e) => setTax(e.target.value)}
                placeholder="0.00"
              />
              <Select
                label="Category"
                options={EXPENSE_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              />
            </div>
            {!amount && (
              <p className="text-body-xs text-danger">No total was detected. Enter the amount manually.</p>
            )}

            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-label-md font-label text-on-surface">Items extracted from receipt</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setItems((prev) => [...prev, { name: '', quantity: '1', unitPrice: '' }])}
                  leftIcon={<Plus className="h-4 w-4" />}
                >
                  Add item
                </Button>
              </div>
              {items.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant rounded-lg bg-surface-container-lowest p-3">
                  No items were detected. Add them here, or continue without item-level splitting.
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  <div className="hidden sm:grid grid-cols-[1fr_70px_100px_32px] gap-2 text-body-xs text-on-surface-variant px-1">
                    <span>Item</span>
                    <span>Qty</span>
                    <span>Unit price (₹)</span>
                    <span />
                  </div>
                  {items.map((item, index) => (
                    <div key={index} className="grid grid-cols-[1fr_60px_90px_32px] sm:grid-cols-[1fr_70px_100px_32px] gap-2 items-center">
                      <Input
                        aria-label={`Item ${index + 1} name`}
                        value={item.name}
                        onChange={(e) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, name: e.target.value } : row)))}
                        placeholder="Item name"
                      />
                      <Input
                        aria-label={`Item ${index + 1} quantity`}
                        type="number"
                        min="1"
                        step="1"
                        value={item.quantity}
                        onChange={(e) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, quantity: e.target.value } : row)))}
                      />
                      <Input
                        aria-label={`Item ${index + 1} unit price`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.unitPrice}
                        onChange={(e) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, unitPrice: e.target.value } : row)))}
                      />
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}
                        aria-label={`Remove item ${index + 1}`}
                        className="h-11 w-11 shrink-0 rounded-md text-on-surface-variant hover:text-danger hover:bg-surface-container flex items-center justify-center"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  <p className="text-body-xs text-on-surface-variant text-right px-1">
                    Items total: ₹{itemsTotal.toFixed(2)}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
