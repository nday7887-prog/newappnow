import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Facebook,
  Image as ImageIcon,
  Share2,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  AppendixPhoto,
  AttendanceEntry,
  RoleSortConfig,
  SessionMeta,
} from '../types/attendance';
import type {
  ReportTemplateSchema,
  SessionReportTemplatesState,
} from '../types/reportTemplates';
import { BUILT_IN_REPORT_TEMPLATE_OPTIONS } from '../utils/reportTemplates';
import {
  buildFacebookCaptions,
  buildSocialImageFileName,
  renderSocialGraphicCanvas,
  resolveSocialTemplateLabel,
  type SocialCaptionStyle,
  type SocialGraphicAspect,
} from '../utils/socialPostKit';

interface SocialPostModalProps {
  open: boolean;
  meta: SessionMeta;
  entries: readonly AttendanceEntry[];
  photos: readonly AppendixPhoto[];
  language: AppLanguage;
  shareUrl: string;
  roleSortConfig?: RoleSortConfig;
  templateState?: SessionReportTemplatesState;
  customReportTemplates?: readonly ReportTemplateSchema[];
  onClose: () => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function downloadDataUrl(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function SocialPostModal({
  open,
  meta,
  entries,
  photos,
  language,
  shareUrl,
  roleSortConfig,
  templateState,
  customReportTemplates,
  onClose,
  onNotify,
}: SocialPostModalProps) {
  const isEn = language === 'en';
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [captionStyle, setCaptionStyle] = useState<SocialCaptionStyle>('official');
  const [captionTemplateId, setCaptionTemplateId] = useState<string>(
    templateState?.activeTemplateId || 'standard_workshop'
  );
  const [captionDraft, setCaptionDraft] = useState('');
  const [copied, setCopied] = useState(false);
  const [aspect, setAspect] = useState<SocialGraphicAspect>('landscape');
  const [selectedCoverPhotoId, setSelectedCoverPhotoId] = useState<string>(
    photos[0]?.id || 'none'
  );
  const [sharingNative, setSharingNative] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCaptionTemplateId(templateState?.activeTemplateId || 'standard_workshop');
  }, [open, templateState?.activeTemplateId]);

  const captionSet = useMemo(
    () =>
      buildFacebookCaptions({
        meta,
        entries,
        language,
        shareUrl,
        roleSortConfig,
        templateState,
        customTemplates: customReportTemplates,
        templateIdOverride: captionTemplateId,
      }),
    [meta, entries, language, shareUrl, roleSortConfig, templateState, customReportTemplates, captionTemplateId]
  );

  useEffect(() => {
    if (!open) return;
    setCaptionDraft(captionSet[captionStyle]);
    setCopied(false);
  }, [open, captionStyle, captionSet]);

  useEffect(() => {
    if (!open) return;
    if (selectedCoverPhotoId !== 'none' && !photos.some((p) => p.id === selectedCoverPhotoId)) {
      setSelectedCoverPhotoId(photos[0]?.id || 'none');
    } else if (!selectedCoverPhotoId && photos.length > 0) {
      setSelectedCoverPhotoId(photos[0].id);
    }
  }, [open, photos, selectedCoverPhotoId]);

  const coverPhoto = useMemo(
    () =>
      selectedCoverPhotoId === 'none'
        ? null
        : photos.find((p) => p.id === selectedCoverPhotoId) || null,
    [photos, selectedCoverPhotoId]
  );

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    let active = true;
    const canvas = canvasRef.current;

    void (async () => {
      try {
        if (typeof document !== 'undefined' && document.fonts?.ready) {
          await document.fonts.ready;
        }
        if (!active) return;
        await renderSocialGraphicCanvas(canvas, {
          meta,
          entries,
          coverPhoto,
          aspect,
          language,
          templateState,
          customTemplates: customReportTemplates,
          templateIdOverride: captionTemplateId,
        });
      } catch (err) {
        console.error('Social card render error:', err);
      }
    })();

    return () => {
      active = false;
    };
  }, [open, meta, entries, coverPhoto, aspect, language, templateState, customReportTemplates, captionTemplateId]);

  if (!open) return null;

  const topicLabel = meta.reportTitle.trim() || meta.title.trim() || 'Report';
  const fbSharerHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
    shareUrl || (typeof window !== 'undefined' ? window.location.href : '')
  )}&quote=${encodeURIComponent(captionDraft.slice(0, 500))}`;

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(captionDraft);
      setCopied(true);
      onNotify(
        isEn ? 'Caption copied — ready to paste on Facebook!' : 'បានចម្លង Caption រួចរាល់ — អាចបិទភ្ជាប់លើ Facebook បាន!',
        'success'
      );
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify(
        isEn ? 'Please select and copy the caption text manually.' : 'សូមជ្រើសរើសអត្ថបទ Caption រួចចម្លងដោយដៃ។',
        'info'
      );
    }
  };

  const handleDownloadCover = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const fileName = buildSocialImageFileName(
        topicLabel,
        aspect === 'square' ? 'cover_square' : 'cover_landscape'
      );
      downloadBlob(blob, fileName);
      onNotify(
        isEn ? 'Social cover image downloaded!' : 'បានទាញយករូបភាពក្របសម្រាប់ Facebook រួចរាល់!',
        'success'
      );
    }, 'image/png');
  };

  const handleDownloadSinglePhoto = (photo: AppendixPhoto, idx: number) => {
    const fileName = buildSocialImageFileName(topicLabel, 'photo', idx);
    downloadDataUrl(photo.dataUrl, fileName);
    onNotify(
      isEn ? `Downloaded photo ${idx + 1}` : `បានទាញយករូបភាពទី ${idx + 1}`,
      'success'
    );
  };

  const handleDownloadAllPhotos = () => {
    photos.forEach((photo, idx) => {
      window.setTimeout(() => {
        downloadDataUrl(photo.dataUrl, buildSocialImageFileName(topicLabel, 'photo', idx));
      }, idx * 250);
    });
    onNotify(
      isEn
        ? `Downloading ${photos.length} photos...`
        : `កំពុងទាញយករូបភាពទាំង ${photos.length} សន្លឹក...`,
      'success'
    );
  };

  const handleNativeShareWithImage = async () => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      await handleCopyCaption();
      return;
    }
    setSharingNative(true);
    try {
      const files: File[] = [];
      const canvas = canvasRef.current;
      if (canvas) {
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (blob) {
          const fname = buildSocialImageFileName(
            topicLabel,
            aspect === 'square' ? 'cover_square' : 'cover_landscape'
          );
          files.push(new File([blob], fname, { type: 'image/png' }));
        }
      }
      if (files.length > 0 && navigator.canShare && navigator.canShare({ files })) {
        await navigator.share({
          title: topicLabel,
          text: captionDraft,
          files,
        });
      } else {
        await navigator.share({
          title: topicLabel,
          text: captionDraft,
          url: shareUrl,
        });
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        await handleCopyCaption();
      }
    } finally {
      setSharingNative(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="social-post-modal-title"
      data-testid="social-post-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="bg-white border border-slate-200 rounded-none sm:rounded-2xl w-full max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#1877F2]/10 text-[#1877F2] flex items-center justify-center shrink-0">
              <Facebook className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="social-post-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                {isEn ? 'Post to Facebook / Social Media' : 'បង្ហោះក្នុង Facebook និងបណ្តាញសង្គម'}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {isEn
                  ? 'Copy ready-made captions and download images for posting'
                  : 'ចម្លង Caption រួចរាល់ និងទាញយករូបភាពដាក់បង្ហោះបានភ្លាមៗ'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'បិទ'}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* 1. Ready-to-copy Captions */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-bold text-slate-800">
                {isEn ? '1. Ready-to-Copy Caption' : '១. អត្ថបទ Caption សម្រាប់ចម្លង'}
              </h3>
              <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-lg border border-slate-300 bg-slate-100 p-0.5">
                {(
                  [
                    { id: 'official', km: 'ផ្លូវការ', en: 'Official' },
                    { id: 'short', km: 'ខ្លី-ទាក់ទាញ', en: 'Short' },
                    { id: 'invite', km: 'អញ្ជើញ / Link', en: 'Invite' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`social-caption-tab-${tab.id}`}
                    onClick={() => setCaptionStyle(tab.id)}
                    className={`px-2.5 py-1.5 sm:py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap text-center ${
                      captionStyle === tab.id
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {isEn ? tab.en : tab.km}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5">
              <label
                htmlFor="social-template-select"
                className="text-xs font-medium text-slate-600 shrink-0"
              >
                {isEn ? 'Report template:' : 'ប្រភេទទម្រង់របាយការណ៍៖'}
              </label>
              <select
                id="social-template-select"
                data-testid="social-template-select"
                value={captionTemplateId}
                onChange={(e) => setCaptionTemplateId(e.target.value)}
                className="w-full sm:flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
              >
                {BUILT_IN_REPORT_TEMPLATE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {isEn ? opt.nameEn : opt.nameKm}
                  </option>
                ))}
                {(customReportTemplates || []).map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {resolveSocialTemplateLabel(tpl.id, customReportTemplates, language)}
                  </option>
                ))}
              </select>
            </div>

            <textarea
              rows={7}
              data-testid="social-caption-textarea"
              value={captionDraft}
              onChange={(e) => setCaptionDraft(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm font-battambang leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                data-testid="social-copy-caption-btn"
                onClick={() => void handleCopyCaption()}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl transition-colors ${
                  copied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>
                  {copied
                    ? isEn
                      ? 'Copied!'
                      : 'បានចម្លងរួច!'
                    : isEn
                      ? 'Copy Caption'
                      : 'ចម្លង Caption'}
                </span>
              </button>

              <button
                type="button"
                disabled={sharingNative}
                onClick={() => void handleNativeShareWithImage()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>{isEn ? 'Share Image + Text' : 'ចែករំលែករូប + Caption'}</span>
              </button>

              <a
                href={fbSharerHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors"
              >
                <Facebook className="w-4 h-4" />
                <span>{isEn ? 'Open Facebook' : 'បើក Facebook'}</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </a>
            </div>
          </section>

          {/* 2. Downloadable Social Cover Card */}
          <section className="space-y-3 pt-4 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-bold text-slate-800">
                {isEn ? '2. Social Media Cover Image' : '២. រូបភាពក្របសម្រាប់បង្ហោះ Facebook'}
              </h3>
              <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setAspect('landscape')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                    aspect === 'landscape'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  1200×630
                </button>
                <button
                  type="button"
                  onClick={() => setAspect('square')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                    aspect === 'square'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  1080×1080
                </button>
              </div>
            </div>

            <div className="bg-slate-100 border border-slate-200 rounded-xl p-3 flex flex-col items-center gap-3">
              <canvas
                ref={canvasRef}
                data-testid="social-cover-canvas"
                className={`w-full rounded-lg shadow-xs bg-slate-900 ${
                  aspect === 'square' ? 'max-w-[340px]' : 'max-w-[560px]'
                } h-auto`}
              />

              {photos.length > 0 && (
                <div className="w-full space-y-1.5">
                  <p className="text-[11px] font-medium text-slate-600">
                    {isEn ? 'Choose cover background:' : 'ជ្រើសរើសរូបភាពផ្ទៃខាងក្រោយក្រប៖'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedCoverPhotoId('none')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                        selectedCoverPhotoId === 'none'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {isEn ? 'Official Gradient' : 'ផ្ទៃខៀវផ្លូវការ'}
                    </button>
                    {photos.map((photo, idx) => {
                      const active = selectedCoverPhotoId === photo.id;
                      return (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => setSelectedCoverPhotoId(photo.id)}
                          className={`relative w-12 h-9 rounded-md overflow-hidden border-2 transition-colors ${
                            active ? 'border-indigo-600 ring-2 ring-indigo-200' : 'border-white'
                          }`}
                          title={photo.caption || `Photo ${idx + 1}`}
                        >
                          <img
                            src={photo.dataUrl}
                            alt={photo.caption || `Photo ${idx + 1}`}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                data-testid="social-download-cover-btn"
                onClick={handleDownloadCover}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold rounded-xl transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>{isEn ? 'Download Cover Image (PNG)' : 'ទាញយករូបភាពក្រប (PNG)'}</span>
              </button>
            </div>
          </section>

          {/* 3. Appendix Photos Download Grid */}
          <section className="space-y-3 pt-4 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-indigo-600" />
                <span>
                  {isEn
                    ? `3. Activity Photos (${photos.length})`
                    : `៣. រូបភាពសកម្មភាពសម្រាប់ទាញយក (${photos.length})`}
                </span>
              </h3>
              {photos.length > 1 && (
                <button
                  type="button"
                  onClick={handleDownloadAllPhotos}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Download All' : 'ទាញយកទាំងអស់'}</span>
                </button>
              )}
            </div>

            {photos.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-500">
                {isEn
                  ? 'No activity photos uploaded yet. You can still use the cover image above, or upload/capture photos in the Photo Appendix tab.'
                  : 'មិនទាន់មានរូបភាពសកម្មភាពទេ។ អ្នកអាចទាញយករូបភាពក្របខាងលើ ឬបន្ថែមរូបភាពក្នុងផ្នែកឧបសម្ព័ន្ធរូបភាពជាមុនសិន។'}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {photos.map((photo, idx) => (
                  <div
                    key={photo.id}
                    className="bg-slate-50 border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-slate-200 overflow-hidden">
                      <img
                        src={photo.dataUrl}
                        alt={photo.caption || `Photo ${idx + 1}`}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <div className="p-2 flex flex-col gap-1.5">
                      <p className="text-[11px] font-medium text-slate-700 truncate">
                        {photo.caption || `${isEn ? 'Photo' : 'រូបភាព'} ${idx + 1}`}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleDownloadSinglePhoto(photo, idx)}
                        className="w-full inline-flex items-center justify-center gap-1 px-2 py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-[11px] font-semibold transition-colors"
                      >
                        <Download className="w-3 h-3" />
                        <span>{isEn ? 'Download' : 'ទាញយក'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold rounded-lg transition-colors"
          >
            {isEn ? 'Close' : 'បិទ'}
          </button>
        </div>
      </div>
    </div>
  );
}
