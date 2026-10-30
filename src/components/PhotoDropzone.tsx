import React, { useState, useRef } from 'react';
import { Camera, UploadCloud, X, Plus, Eye, Image as ImageIcon } from 'lucide-react';

export interface PhotoDropzoneProps {
  value?: string;
  values?: string[];
  onChange?: (dataUrl: string) => void;
  onValuesChange?: (dataUrls: string[]) => void;
  onClear?: () => void;
  multiple?: boolean;
  maxFiles?: number;
  label?: string;
  placeholder?: string;
  accentColor?: 'amber' | 'purple' | 'teal' | 'blue';
  maxDimension?: number;
  quality?: number;
}

export const PhotoDropzone: React.FC<PhotoDropzoneProps> = ({
  value,
  values = [],
  onChange,
  onValuesChange,
  onClear,
  multiple = false,
  maxFiles = 10,
  label = 'Upload Photo (Optional)',
  placeholder = 'Drag & drop photo here or click to browse',
  accentColor = 'amber',
  maxDimension = 800,
  quality = 0.8,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [previewModalUrl, setPreviewModalUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const colorStylesMap = {
    amber: {
      borderDrag: 'border-amber-400 bg-amber-500/10 shadow-lg shadow-amber-500/10',
      borderDefault: 'border-slate-800 hover:border-amber-500/50 bg-slate-950/60 hover:bg-slate-900',
      textAccent: 'text-amber-400',
      labelColor: 'text-amber-300',
      badgeBg: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      previewBorder: 'border-amber-500/40',
      buttonBg: 'bg-amber-500 hover:bg-amber-400 text-slate-950',
    },
    purple: {
      borderDrag: 'border-purple-400 bg-purple-500/10 shadow-lg shadow-purple-500/10',
      borderDefault: 'border-slate-800 hover:border-purple-500/50 bg-slate-950/60 hover:bg-slate-900',
      textAccent: 'text-purple-400',
      labelColor: 'text-purple-300',
      badgeBg: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
      previewBorder: 'border-purple-500/40',
      buttonBg: 'bg-purple-600 hover:bg-purple-500 text-white',
    },
    teal: {
      borderDrag: 'border-teal-400 bg-teal-500/10 shadow-lg shadow-teal-500/10',
      borderDefault: 'border-slate-800 hover:border-teal-500/50 bg-slate-950/60 hover:bg-slate-900',
      textAccent: 'text-teal-400',
      labelColor: 'text-teal-300',
      badgeBg: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
      previewBorder: 'border-teal-500/40',
      buttonBg: 'bg-teal-500 hover:bg-teal-400 text-slate-950',
    },
    blue: {
      borderDrag: 'border-blue-400 bg-blue-500/10 shadow-lg shadow-blue-500/10',
      borderDefault: 'border-slate-800 hover:border-blue-500/50 bg-slate-950/60 hover:bg-slate-900',
      textAccent: 'text-blue-400',
      labelColor: 'text-blue-300',
      badgeBg: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
      previewBorder: 'border-blue-500/40',
      buttonBg: 'bg-blue-600 hover:bg-blue-500 text-white',
    },
  };

  const colorStyles = (accentColor && colorStylesMap[accentColor]) ? colorStylesMap[accentColor] : colorStylesMap.amber;

  // Compress single file to dataUrl
  const compressFile = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('Invalid image file type.'));
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new window.Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;

          if (width > maxDimension || height > maxDimension) {
            if (width > height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve(dataUrl);
        };
        img.onerror = () => reject(new Error('Failed to load image.'));
        img.src = event.target?.result as string;
      };
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.readAsDataURL(file);
    });
  };

  // Process incoming file list (single or multiple)
  const processFiles = async (filesList: FileList | File[]) => {
    const rawFiles = Array.from(filesList).filter((f) => f && f.type.startsWith('image/'));
    if (rawFiles.length === 0) {
      alert('Please select valid image files (PNG, JPG, JPEG, WEBP).');
      return;
    }

    setIsCompressing(true);
    try {
      if (multiple) {
        const compressedList = await Promise.all(rawFiles.map((f) => compressFile(f)));
        const combined = [...(values || []), ...compressedList].slice(0, maxFiles);
        onValuesChange?.(combined);
        if (combined.length > 0) {
          onChange?.(combined[0]);
        }
      } else {
        const singleUrl = await compressFile(rawFiles[0]);
        onChange?.(singleUrl);
        onValuesChange?.([singleUrl]);
      }
    } catch (err: any) {
      console.warn('Image processing error:', err);
      alert('Failed to process image: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsCompressing(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(e.target.files);
    }
    // reset input so same file can be selected again
    e.target.value = '';
  };

  const handleRemovePhotoAt = (index: number) => {
    if (multiple) {
      const updated = (values || []).filter((_, i) => i !== index);
      onValuesChange?.(updated);
      onChange?.(updated[0] || '');
      if (updated.length === 0 && onClear) {
        onClear();
      }
    } else {
      onClear?.();
      onChange?.('');
      onValuesChange?.([]);
    }
  };

  const currentMultiplePhotos = multiple ? (values || []) : (value ? [value] : []);
  const hasPhotos = multiple ? currentMultiplePhotos.length > 0 : Boolean(value);

  return (
    <div className="space-y-2">
      {/* Label and Header Actions */}
      <div className="flex items-center justify-between">
        <label className={`text-xs font-semibold flex items-center gap-1.5 ${colorStyles.labelColor}`}>
          <Camera className={`w-3.5 h-3.5 ${colorStyles.textAccent}`} />
          <span>{label}</span>
          {multiple && hasPhotos && (
            <span className={`px-2 py-0.2 rounded-full text-[10px] font-mono border ${colorStyles.badgeBg}`}>
              {currentMultiplePhotos.length} {currentMultiplePhotos.length === 1 ? 'photo' : 'photos'}
            </span>
          )}
        </label>

        {hasPhotos && (
          <div className="flex items-center gap-2">
            {multiple && currentMultiplePhotos.length < maxFiles && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`text-[11px] font-semibold ${colorStyles.textAccent} hover:underline cursor-pointer flex items-center gap-1`}
              >
                <Plus className="w-3 h-3" />
                <span>Add More</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClear?.();
                onValuesChange?.([]);
                onChange?.('');
              }}
              className="text-[11px] text-rose-400 hover:text-rose-300 underline cursor-pointer flex items-center gap-1"
            >
              <X className="w-3 h-3" />
              <span>Clear {multiple && currentMultiplePhotos.length > 1 ? 'All' : 'Photo'}</span>
            </button>
          </div>
        )}
      </div>

      {/* MULTIPLE PHOTOS GALLERY VIEW */}
      {multiple && hasPhotos ? (
        <div className="space-y-3 p-3 rounded-xl bg-slate-950 border border-slate-800">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {currentMultiplePhotos.map((photoUrl, idx) => (
              <div
                key={`photo-${idx}`}
                className="group relative rounded-xl overflow-hidden border border-slate-800 bg-slate-900 aspect-square flex items-center justify-center shadow-xs"
              >
                <img
                  src={photoUrl}
                  alt={`Proof ${idx + 1}`}
                  className="w-full h-full object-cover transition-transform group-hover:scale-105"
                />

                {/* Photo sequence badge */}
                <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-950/80 backdrop-blur-xs text-[10px] font-mono text-amber-300 font-bold border border-slate-700">
                  #{idx + 1}
                </div>

                {/* Overlay actions on hover */}
                <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewModalUrl(photoUrl)}
                    className="p-1.5 bg-slate-800/90 hover:bg-slate-700 text-white rounded-lg transition-colors cursor-pointer"
                    title="View Full Size"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemovePhotoAt(idx)}
                    className="p-1.5 bg-rose-600/90 hover:bg-rose-500 text-white rounded-lg transition-colors cursor-pointer"
                    title="Remove Photo"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}

            {/* + Add Card inside grid */}
            {currentMultiplePhotos.length < maxFiles && (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl border-2 border-dashed border-slate-850 hover:border-amber-500/60 bg-slate-900/40 hover:bg-slate-900 aspect-square flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors text-slate-400 hover:text-amber-400"
              >
                <Plus className="w-5 h-5" />
                <span className="text-[10px] font-semibold">Add Photo</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-850">
            <span>{currentMultiplePhotos.length} of {maxFiles} max photos attached</span>
            <span className="text-amber-400/90">Hover to preview or delete</span>
          </div>
        </div>
      ) : !multiple && value ? (
        /* SINGLE PHOTO VIEW (FOR DIE TOOLING) */
        <div className={`p-3 rounded-xl bg-slate-950 border ${colorStyles.previewBorder} flex items-center justify-between gap-3`}>
          <div 
            onClick={() => setPreviewModalUrl(value)}
            className="flex items-center gap-3 cursor-pointer group"
          >
            <img
              src={value}
              alt="Uploaded Preview"
              className="w-16 h-14 object-cover rounded-lg border border-slate-700 shadow-sm group-hover:opacity-90"
            />
            <div className="space-y-0.5">
              <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${colorStyles.badgeBg}`}>
                Photo Attached
              </span>
              <p className="text-[11px] text-slate-400 group-hover:text-amber-300 transition-colors">
                Click to preview full size 🔍
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-750 text-slate-200 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            Change Photo
          </button>
        </div>
      ) : (
        /* EMPTY DROPZONE CARD */
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`p-4 rounded-xl border-2 border-dashed transition-all cursor-pointer text-center space-y-1.5 ${
            isDragging ? colorStyles.borderDrag : colorStyles.borderDefault
          }`}
        >
          <div className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto text-slate-400">
            {isDragging ? (
              <UploadCloud className={`w-4 h-4 ${colorStyles.textAccent} animate-bounce`} />
            ) : (
              <Camera className="w-4 h-4 text-slate-400" />
            )}
          </div>
          <div className="text-xs font-medium text-slate-300">
            {isCompressing ? (
              <span className="text-teal-400 animate-pulse">Processing {multiple ? 'images' : 'image'}...</span>
            ) : isDragging ? (
              <span className={colorStyles.textAccent}>Drop {multiple ? 'photos' : 'image'} here!</span>
            ) : (
              <span>{placeholder}</span>
            )}
          </div>
          <p className="text-[10px] text-slate-500">
            {multiple ? 'Select or drop multiple images at once (PNG, JPG, WEBP)' : 'Drag & drop from desktop or click to upload PNG, JPG, or WEBP'}
          </p>
        </div>
      )}

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple={multiple}
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Full size preview modal */}
      {previewModalUrl && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="relative max-w-3xl max-h-[85vh] bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden shadow-2xl flex flex-col">
            <div className="px-4 py-2.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-amber-400" />
                <span>Full Size Image Preview</span>
              </span>
              <button
                type="button"
                onClick={() => setPreviewModalUrl(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 overflow-auto flex items-center justify-center bg-slate-950/90">
              <img
                src={previewModalUrl}
                alt="Enlarged preview"
                className="max-h-[75vh] w-auto object-contain rounded-lg border border-slate-800"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
