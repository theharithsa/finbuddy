import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { AlertCircle, FileText, LockKeyhole, ReceiptText, ScanReceipt } from '@/components/brand/Icons';
import { Button } from '@/components/ui/button';
import { validateReceiptFile } from './receipt-file';

interface ReceiptPickerProps {
  file: File | null;
  savedName?: string;
  disabled: boolean;
  reading: boolean;
  status: string;
  attachment?: { checked: boolean; onChange: (checked: boolean) => void };
  onSelect: (file: File) => void;
  onClear: () => void;
  onSkip: () => void;
}

function LocalImage({ file }: { file: File }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const image = ref.current;
    if (!image || typeof URL.createObjectURL !== 'function') return;
    const url = URL.createObjectURL(file);
    image.hidden = true;
    image.src = url;
    return () => {
      image.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return <img ref={ref} alt="" hidden onLoad={(event) => { event.currentTarget.hidden = false; }} onError={(event) => { event.currentTarget.hidden = true; }} />;
}

function fileDetails(file: File): string {
  const type = file.type === 'application/pdf' ? 'PDF' : file.type.split('/')[1].toUpperCase() + ' image';
  const bytes = file.size;
  let size = bytes + ' B';
  if (bytes >= 1024 * 1024) size = Number((bytes / (1024 * 1024)).toFixed(1)) + ' MB';
  else if (bytes >= 1024) size = Math.round(bytes / 1024) + ' KB';
  return type + ' · ' + size;
}

export function ReceiptPicker({ file, savedName, disabled, reading, status, attachment, onSelect, onClear, onSkip }: ReceiptPickerProps) {
  const id = useId();
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const name = file?.name || savedName;
  const title = savedName ? 'Replace receipt' : 'Scan a bill';
  const image = file?.type.startsWith('image/');

  function select(files: FileList | null) {
    if (disabled || !files?.length) return;
    if (files.length > 1) {
      setError('Choose one bill at a time.');
      return;
    }
    const next = files[0];
    try {
      validateReceiptFile(next);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Choose a photo or PDF up to 5 MB.');
      return;
    }
    setError('');
    onSelect(next);
  }

  function dragOver(event: DragEvent<HTMLLabelElement>) {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
    setDragging(!disabled);
  }

  return (
    <div className="m3-receipt-picker">
      <label
        className="m3-receipt-target" data-dragging={dragging || undefined} data-disabled={disabled || undefined}
        onDragOver={dragOver} onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (event.dataTransfer.types.includes('Files')) select(event.dataTransfer.files);
        }}
      >
        <input
          className="m3-receipt-input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
          aria-labelledby={id + '-label ' + id + '-action'} aria-describedby={[id + '-detail', name && id + '-filename', error && id + '-error'].filter(Boolean).join(' ')}
          aria-invalid={error ? true : undefined} disabled={disabled}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              if (event.repeat) return;
              const input = event.currentTarget;
              if (typeof input.showPicker === 'function') {
                try { input.showPicker(); return; } catch { /* Older embedded browsers use click. */ }
              }
              input.click();
            }
          }}
          onChange={(event) => { select(event.currentTarget.files); event.currentTarget.value = ''; }}
        />
        <span className="m3-receipt-visual" aria-hidden="true">
          {name ? (image ? <ReceiptText /> : <FileText />) : <ScanReceipt />}
          {file && image && <LocalImage file={file} />}
        </span>
        <span className="m3-receipt-copy">
          <span id={id + '-label'} className={name ? 'sr-only' : 'm3-receipt-title'}>{title}</span>
          {name && <span className="m3-receipt-title m3-receipt-name" id={id + '-filename'} title={name}>{name}</span>}
          <span className="m3-receipt-detail" id={id + '-detail'}>
            {file ? fileDetails(file) : savedName ? 'Attached to this expense' : <>
              <span className="m3-receipt-drop-hint">Drop a photo or PDF here</span><span className="m3-receipt-touch-hint">Photo or PDF</span> · Up to 5 MB
            </>}
          </span>
        </span>
        <span className="m3-receipt-action" id={id + '-action'}>{dragging ? 'Drop bill' : name ? 'Change file' : 'Choose file'}</span>
        {reading && <span className="m3-receipt-reading" aria-hidden="true" />}
      </label>
      {!name && !error && <small className="m3-receipt-privacy"><LockKeyhole size={14} /> Read on your device</small>}
      {error && <p className="m3-receipt-error" id={id + '-error'} role="alert"><AlertCircle size={16} />{error}</p>}
      <p className="m3-receipt-status" role="status">{status}</p>
      {name && <div className="m3-receipt-tools">
        {attachment && <label className="m3-attach-choice"><input type="checkbox" checked={attachment.checked} disabled={disabled} onChange={(event) => attachment.onChange(event.target.checked)} /> Attach this bill when saving</label>}
        {reading && <Button type="button" variant="ghost" size="sm" onClick={onSkip}>Enter manually</Button>}
        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => { setError(''); onClear(); }}>{file ? 'Clear file' : 'Remove receipt'}</Button>
      </div>}
    </div>
  );
}
