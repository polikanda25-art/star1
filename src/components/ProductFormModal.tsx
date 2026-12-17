import React, { useEffect, useRef, useState } from 'react';
import { Icon, ProductImage } from './UiPrimitives';
import { useConfirm } from '../hooks/useConfirm';
import { useOnlineStatus } from '../hooks/usePWA';
import { aiWriteDescription } from '../lib/aiApi';
import { GST_RATES, REGIONS } from '../lib/config';
import { SheetsApiError, upsertProduct } from '../lib/sheetsApi';
import {
  buildTemplateDescription,
  computeMarginPct,
  safeHttpUrl,
  sanitizeSku,
} from '../lib/validation';
import type { Category, Product, Region } from '../types';

const PRESET_IMAGES: Array<{ label: string; url: string }> = [
  { label: 'Basmati Rice Sack', url: '/src/assets/images/basmati_rice_sack_1797531179680.jpg' },
  { label: 'Sunflower Oil Tin', url: '/src/assets/images/sunflower_oil_tin_1797531180244.jpg' },
  { label: 'Toor Dal Bag', url: '/src/assets/images/toor_dal_bag_1797531185591.jpg' },
  { label: 'Wheat Atta Sack', url: '/src/assets/images/wheat_atta_sack_1797531507958.jpg' },
  { label: 'Mustard Oil Jar', url: '/src/assets/images/mustard_oil_jar_1797531509056.jpg' },
  { label: 'Assam Tea Pack', url: '/src/assets/images/assam_tea_pack_1797531510206.jpg' },
  { label: 'Commercial Detergent Pack', url: '/src/assets/images/commercial_detergent_pack_1797531181178.jpg' },
  { label: 'Dishwash Liquid Can', url: '/src/assets/images/dishwash_liquid_can_1797531511558.jpg' },
];

interface ProductFormModalProps {
  open: boolean;
  product?: Product | null;
  categories: Category[];
  token: string;
  spreadsheetId: string;
  onClose: () => void;
  onSaved: (productId: string, isEdit: boolean) => Promise<void>;
  onAuthExpired: () => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function ProductFormModal({
  open,
  product,
  categories,
  token,
  spreadsheetId,
  onClose,
  onSaved,
  onAuthExpired,
  onToast,
}: ProductFormModalProps) {
  const confirm = useConfirm();
  const isOnline = useOnlineStatus();
  const lockRef = useRef(false);

  const defaultCategory = categories[0]?.category || 'Grains & Pulses';

  const [name, setName] = useState('');
  const [skuBarcode, setSkuBarcode] = useState('');
  const [category, setCategory] = useState(defaultCategory);
  const [region, setRegion] = useState<Region>('North');
  const [attributes, setAttributes] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [b2bPrice, setB2bPrice] = useState('');
  const [gstPercent, setGstPercent] = useState('5');
  const [minOrderQty, setMinOrderQty] = useState('1');
  const [stockQty, setStockQty] = useState('0');
  const [isActive, setIsActive] = useState(true);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSource, setAiSource] = useState<'gemini' | 'template' | null>(null);

  useEffect(() => {
    if (!open) return;
    if (product) {
      setName(product.name);
      setSkuBarcode(product.sku_barcode);
      setCategory(product.category || defaultCategory);
      setRegion(product.region);
      setAttributes(product.attributes);
      setDescription(product.description);
      setImageUrl(product.image_url);
      setCostPrice(String(product.cost_price ?? 0));
      setB2bPrice(String(product.b2b_price));
      setGstPercent(String(product.gst_percent));
      setMinOrderQty(String(product.min_order_qty));
      setStockQty(String(product.stock_qty));
      setIsActive(product.is_active);
    } else {
      setName('');
      setSkuBarcode('');
      setCategory(defaultCategory);
      setRegion('North');
      setAttributes('');
      setDescription('');
      setImageUrl(PRESET_IMAGES[0].url);
      setCostPrice('');
      setB2bPrice('');
      setGstPercent('5');
      setMinOrderQty('5');
      setStockQty('25');
      setIsActive(true);
    }
    setError(null);
    setAiError(null);
    setAiSource(null);
    setSaving(false);
    setAiLoading(false);
    lockRef.current = false;
  }, [open, product, defaultCategory]);

  if (!open) return null;

  const isEdit = Boolean(product);
  const parsedCost = Number(costPrice);
  const parsedB2b = Number(b2bPrice);
  const parsedMoq = Number(minOrderQty);
  const parsedStock = Number(stockQty);
  const parsedGst = Number(gstPercent);
  const marginPct =
    Number.isFinite(parsedCost) && Number.isFinite(parsedB2b) && parsedB2b > 0
      ? computeMarginPct(parsedB2b, parsedCost)
      : null;

  const selectedCategoryObj = categories.find((c) => c.category === category);
  const wordCount = description.trim() ? description.trim().split(/\s+/).length : 0;

  const categoryOptions = Array.from(
    new Set([
      ...categories.map((c) => c.category),
      ...(product?.category ? [product.category] : []),
      ...(categories.length === 0
        ? ['Grains & Pulses', 'Cooking Oils', 'Cleaning & Home', 'Spices & Beverages']
        : []),
    ])
  );

  const handleWriteDescription = async () => {
    setAiError(null);
    if (name.trim().length < 2) {
      setAiError('Enter a product name first so Gemini can write a 40–60 word description.');
      return;
    }
    setAiLoading(true);
    const res = await aiWriteDescription(token, {
      name: name.trim(),
      category,
      region,
      attributes: attributes.trim(),
      b2b_price: Number.isFinite(parsedB2b) && parsedB2b > 0 ? parsedB2b : 0,
      min_order_qty: Number.isInteger(parsedMoq) && parsedMoq >= 1 ? parsedMoq : 1,
    });
    setAiLoading(false);
    if (!res.ok) {
      setAiError(res.error);
      return;
    }
    setDescription(res.data.description);
    setAiSource('gemini');
  };

  const handleUseTemplate = () => {
    setAiError(null);
    setDescription(
      buildTemplateDescription({
        name: name.trim() || 'Wholesale Product',
        category,
        region,
        attributes: attributes.trim(),
        min_order_qty: Number.isInteger(parsedMoq) && parsedMoq >= 1 ? parsedMoq : 1,
      })
    );
    setAiSource('template');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockRef.current) return;
    setError(null);

    if (name.trim().length < 2) {
      setError('Product name must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      setError('Cost price must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(parsedB2b) || parsedB2b <= 0) {
      setError('B2B selling price must be greater than 0.');
      return;
    }
    if (!Number.isFinite(parsedGst) || parsedGst < 0 || parsedGst > 100) {
      setError('GST percentage must be between 0 and 100.');
      return;
    }
    if (!Number.isInteger(parsedMoq) || parsedMoq < 1) {
      setError('Minimum order quantity must be a whole number of at least 1.');
      return;
    }
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      setError('Stock quantity must be a whole number of 0 or greater.');
      return;
    }
    const trimmedImg = imageUrl.trim();
    if (trimmedImg && !safeHttpUrl(trimmedImg, true)) {
      setError('Image URL must start with https://, http://, or use a bundled studio photo.');
      return;
    }

    const ok = await confirm({
      title: isEdit ? `Save changes to ${product!.product_id}?` : 'Add new product to Google Sheet?',
      description: isEdit
        ? `This updates "${name.trim()}" in the Products tab.`
        : `This appends "${name.trim()}" as a new row in the Products tab.`,
      details: [
        `Category: ${category} · Region: ${region}`,
        `Cost: ₹${parsedCost.toLocaleString('en-IN')} · B2B: ₹${parsedB2b.toLocaleString('en-IN')} · GST: ${parsedGst}%`,
        `MOQ: ${parsedMoq} · Stock: ${parsedStock} · ${isActive ? 'Active' : 'Inactive'}`,
      ],
      confirmLabel: isEdit ? 'Save Product' : 'Add Product',
    });
    if (!ok) return;

    lockRef.current = true;
    setSaving(true);
    try {
      const savedId = await upsertProduct(
        token,
        spreadsheetId,
        {
          sku_barcode: sanitizeSku(skuBarcode) || '',
          name: name.trim(),
          category,
          region,
          attributes: attributes.trim(),
          description: description.trim(),
          image_url: trimmedImg,
          cost_price: parsedCost,
          b2b_price: parsedB2b,
          gst_percent: parsedGst,
          min_order_qty: parsedMoq,
          stock_qty: parsedStock,
          is_active: isActive,
        },
        product?.product_id
      );
      await onSaved(savedId, isEdit);
      onClose();
    } catch (err) {
      if (err instanceof SheetsApiError && err.isAuthError) {
        onAuthExpired();
        onClose();
        return;
      }
      const msg = err instanceof Error ? err.message : 'Could not save product.';
      setError(msg);
      onToast(msg, 'error');
    } finally {
      lockRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center sm:p-gutter-lg">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-form-title"
        className="w-full max-w-2xl bg-light-surface border border-light-outline-variant rounded-t-xl sm:rounded-xl shadow-xl flex flex-col max-h-[92vh]"
      >
        <div className="px-gutter-xl py-gutter-lg border-b border-light-outline-variant flex items-center justify-between gap-gutter-sm shrink-0">
          <div>
            <h2 id="product-form-title" className="font-headline text-headline-sm text-light-on-surface">
              {isEdit ? `Edit Product · ${product!.product_id}` : 'Add New Product'}
            </h2>
            <p className="font-body text-label-md text-light-on-surface-variant">
              Saved directly to the Products tab in Google Sheets
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close product form"
            className="w-9 h-9 rounded-full hover:bg-light-surface-container flex items-center justify-center disabled:opacity-50"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col flex-1 min-h-0">
          <div className="overflow-y-auto px-gutter-xl py-gutter-lg flex flex-col gap-gutter-md">
            {error && (
              <div
                role="alert"
                className="bg-light-error-container border border-light-error rounded-md p-gutter-md font-body text-body-md text-light-on-error-container"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs sm:col-span-2">
                <span className="font-label text-label-md text-light-on-surface">Product Name *</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Basmati Rice 5kg"
                  className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface">SKU / Barcode</span>
                <input
                  type="text"
                  maxLength={40}
                  value={skuBarcode}
                  onChange={(e) => setSkuBarcode(e.target.value)}
                  placeholder="e.g. HM-RIC-001 (auto if blank)"
                  className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-mono text-mono-md outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface">Category *</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                >
                  {categoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface">Region *</span>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value as Region)}
                  className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                >
                  {REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface">Status</span>
                <select
                  value={isActive ? 'true' : 'false'}
                  onChange={(e) => setIsActive(e.target.value === 'true')}
                  className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                >
                  <option value="true">Active (orderable)</option>
                  <option value="false">Inactive (hidden from orders)</option>
                </select>
              </label>
            </div>

            <div className="bg-light-surface-container-low border border-light-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-light-on-surface">
                  Pricing, Tax &amp; Stock
                </span>
                {marginPct !== null && (
                  <span
                    className={`px-2 py-0.5 rounded-full font-label text-[11px] tabular-nums ${
                      marginPct < 0
                        ? 'bg-light-error-container text-light-on-error-container'
                        : 'bg-light-primary-container text-light-on-primary-container'
                    }`}
                  >
                    Margin: {marginPct.toFixed(1)}%
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Cost Price (₹) *
                  </span>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
                    className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md tabular-nums outline-none focus:border-light-primary"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    B2B Price (₹) *
                  </span>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={b2bPrice}
                    onChange={(e) => setB2bPrice(e.target.value)}
                    className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md tabular-nums outline-none focus:border-light-primary"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">GST % *</span>
                  <select
                    value={gstPercent}
                    onChange={(e) => setGstPercent(e.target.value)}
                    className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md tabular-nums outline-none focus:border-light-primary"
                  >
                    {GST_RATES.map((rate) => (
                      <option key={rate} value={String(rate)}>
                        {rate}%
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">MOQ *</span>
                  <input
                    type="number"
                    required
                    min="1"
                    step="1"
                    value={minOrderQty}
                    onChange={(e) => setMinOrderQty(e.target.value)}
                    className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md tabular-nums outline-none focus:border-light-primary"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Stock Qty *
                  </span>
                  <input
                    type="number"
                    required
                    min="0"
                    step="1"
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md tabular-nums outline-none focus:border-light-primary"
                  />
                </label>
              </div>
            </div>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface">
                Attributes (semicolon-separated)
              </span>
              <input
                type="text"
                maxLength={300}
                value={attributes}
                onChange={(e) => setAttributes(e.target.value)}
                placeholder={
                  selectedCategoryObj?.attribute_names
                    ? `Suggested: ${selectedCategoryObj.attribute_names}`
                    : 'Weight: 5kg; Grain: Extra Long; Shelf Life: 12 months'
                }
                className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
              />
            </label>

            <div className="flex flex-col gap-gutter-xs">
              <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
                <div className="flex items-center gap-gutter-sm">
                  <span className="font-label text-label-md text-light-on-surface">Description</span>
                  <span className="font-body text-label-sm text-light-outline tabular-nums">
                    {wordCount} words
                  </span>
                  {aiSource === 'gemini' && (
                    <span className="px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-[11px]">
                      Drafted by Gemini
                    </span>
                  )}
                  {aiSource === 'template' && (
                    <span className="px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-[11px]">
                      Standard template
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-gutter-xs">
                  <button
                    type="button"
                    disabled={aiLoading || !isOnline}
                    onClick={() => void handleWriteDescription()}
                    className="inline-flex items-center gap-1 px-gutter-md py-1 rounded-md bg-light-primary-container text-light-on-primary-container border border-light-primary/30 font-label text-label-md hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Icon name="auto_awesome" className="text-[16px]" />
                    <span>{aiLoading ? 'Writing…' : 'Write Description'}</span>
                  </button>
                </div>
              </div>
              {aiError && (
                <div className="bg-light-warning-container border border-light-secondary rounded-md p-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
                  <span className="font-body text-label-md text-light-on-warning-container">
                    {aiError}
                  </span>
                  <button
                    type="button"
                    onClick={handleUseTemplate}
                    className="font-label text-label-md text-light-on-warning-container underline whitespace-nowrap"
                  >
                    Use standard template
                  </button>
                </div>
              )}
              <textarea
                rows={3}
                maxLength={800}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (aiSource) setAiSource(null);
                }}
                placeholder="40–60 word commercial wholesale description…"
                className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[96px_1fr] gap-gutter-md items-start">
              <ProductImage
                src={imageUrl}
                alt={name || 'Product preview'}
                sku={sanitizeSku(skuBarcode) || product?.product_id || 'NEW'}
                className="w-24 h-24 object-cover rounded-md border border-light-outline-variant"
              />
              <div className="flex flex-col gap-gutter-sm min-w-0">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface">
                    Studio Photo Preset
                  </span>
                  <select
                    value={PRESET_IMAGES.some((p) => p.url === imageUrl) ? imageUrl : ''}
                    onChange={(e) => {
                      if (e.target.value) setImageUrl(e.target.value);
                    }}
                    className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm font-body text-body-md outline-none focus:border-light-primary"
                  >
                    <option value="">Custom image URL…</option>
                    {PRESET_IMAGES.map((img) => (
                      <option key={img.url} value={img.url}>
                        {img.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Image URL (https:// or bundled asset)
                  </span>
                  <input
                    type="text"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="https://example.com/product.jpg"
                    className="bg-light-surface border border-light-outline-variant rounded-md px-gutter-md py-gutter-xs font-mono text-[12px] outline-none focus:border-light-primary"
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="px-gutter-xl py-gutter-md border-t border-light-outline-variant flex items-center justify-end gap-gutter-sm shrink-0 bg-light-surface-container-low rounded-b-xl">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-gutter-lg py-gutter-sm rounded-md border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-lg hover:bg-light-surface-container disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !isOnline}
              className="px-gutter-xl py-gutter-sm rounded-md bg-light-primary text-light-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-50"
            >
              {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
