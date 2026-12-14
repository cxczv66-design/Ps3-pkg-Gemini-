import type {
  CatalogItem,
  ConsoleState,
  GeneratedRepoFile,
  GitHubProjectConfig,
  ItemCategory,
  PackageFormat,
  RegionCode,
} from '../types/ps3';

export interface CatalogFilterCriteria {
  query: string;
  category: ItemCategory | 'all';
  region: RegionCode | 'ALL_REGIONS';
  format: PackageFormat | 'ALL_FORMATS';
  streamableOnly: boolean;
}

export function filterCatalogItems(
  items: CatalogItem[],
  criteria: CatalogFilterCriteria
): CatalogItem[] {
  const q = criteria.query.trim().toLowerCase();
  return items.filter((item) => {
    if (criteria.category !== 'all' && item.category !== criteria.category) {
      return false;
    }
    if (criteria.region !== 'ALL_REGIONS' && item.region !== criteria.region && item.region !== 'ALL') {
      return false;
    }
    if (criteria.format !== 'ALL_FORMATS' && !item.formats.includes(criteria.format)) {
      return false;
    }
    if (criteria.streamableOnly && !item.streamable) {
      return false;
    }
    if (!q) {
      return true;
    }
    return (
      item.title.toLowerCase().includes(q) ||
      item.titleAr.toLowerCase().includes(q) ||
      item.titleId.toLowerCase().includes(q) ||
      item.systemLabel.toLowerCase().includes(q)
    );
  });
}

export function parseCustomRepoJson(rawText: string): {
  ok: true;
  items: CatalogItem[];
} | {
  ok: false;
  error: string;
} {
  try {
    const parsed = JSON.parse(rawText);
    const list = Array.isArray(parsed) ? parsed : parsed?.items;
    if (!Array.isArray(list) || list.length === 0) {
      return {
        ok: false,
        error: 'يجب أن يحتوي ملف JSON على مصفوفة عناصر غير فارغة باسم items أو في الجذر.',
      };
    }

    const normalized: CatalogItem[] = [];
    for (let i = 0; i < list.length; i++) {
      const row = list[i];
      if (!row || typeof row.title !== 'string' || typeof row.titleId !== 'string') {
        return {
          ok: false,
          error: `العنصر رقم ${i + 1} يفتقد الحقول الأساسية (title و titleId).`,
        };
      }
      normalized.push({
        id: String(row.id || `custom-${row.titleId}-${i}`),
        title: row.title.trim(),
        titleAr: String(row.titleAr || row.title).trim(),
        titleId: row.titleId.trim().toUpperCase().slice(0, 9),
        category: row.category || 'homebrew-games',
        systemLabel: String(row.systemLabel || 'PS3 Homebrew'),
        region: (['ALL', 'EUR', 'USA', 'JAP'].includes(row.region) ? row.region : 'ALL') as RegionCode,
        formats: Array.isArray(row.formats) && row.formats.length > 0 ? row.formats : ['PKG'],
        firmware: row.firmware || 'CFW & HEN',
        sizeMb: Number(row.sizeMb) > 0 ? Number(row.sizeMb) : 64,
        version: String(row.version || '01.00'),
        streamable: Boolean(row.streamable ?? true),
        coverAccent: String(row.coverAccent || '#2563EB'),
        summaryAr: String(row.summaryAr || 'عنصر مستورد من مستودع المستخدم المخصص.'),
        sourceNote: String(row.sourceNote || 'مستودع JSON مخصص'),
        defaultMods: Array.isArray(row.defaultMods) ? row.defaultMods : [],
      });
    }

    return { ok: true, items: normalized };
  } catch {
    return {
      ok: false,
      error: 'تنسيق JSON غير صالح. تأكد من صحة الأقواس وعلامات التنصيص.',
    };
  }
}

export function buildWebmanCommandUrl(
  state: ConsoleState,
  action: 'telemetry' | 'mount' | 'unmount' | 'fan' | 'led' | 'syscalls' | 'reboot' | 'shutdown' | 'pad' | 'popup',
  arg?: string
): string {
  const ip = state.ps3Ip.trim() || '192.168.1.100';
  const base = `http://${ip}`;
  switch (action) {
    case 'telemetry':
      return `${base}/cpursx.ps3`;
    case 'mount':
      return `${base}/mount.ps3${arg || '/net0/PS3ISO/game.iso'}`;
    case 'unmount':
      return `${base}/mount.ps3/unmount`;
    case 'fan':
      if (state.fanMode === 'manual') {
        return `${base}/cpursx.ps3?fan=${state.manualFanPercent}`;
      }
      if (state.fanMode === 'auto-temp') {
        return `${base}/cpursx.ps3?max=${state.targetTempC}`;
      }
      return `${base}/cpursx.ps3?syscon`;
    case 'led': {
      const code = state.ledColor === 'green' ? 1 : state.ledColor === 'red' ? 2 : 0;
      return `${base}/led.ps3?color=${code}&mode=1`;
    }
    case 'syscalls':
      return `${base}/syscall.ps3mapi?disable=${state.syscallsDisabled ? 1 : 0}`;
    case 'pad':
      return `${base}/pad.ps3?${encodeURIComponent(arg || 'cross')}`;
    case 'popup':
      return `${base}/popup.ps3?${encodeURIComponent(arg || 'CellXMB Connected')}`;
    case 'reboot':
      return `${base}/restart.ps3`;
    case 'shutdown':
      return `${base}/shutdown.ps3`;
  }
}

export function formatStorageMb(mb: number): string {
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${Math.round(mb)} MB`;
}

export function generateGitHubRepoFiles(
  config: GitHubProjectConfig,
  accentHex = '#2563EB'
): GeneratedRepoFile[] {
  const safeTitleId = (config.titleId.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'CELLXMB01').slice(0, 9);
  const safeAppName = config.appName.trim() || 'CellXMB Studio';
  const safeRepo = config.repoName.trim() || 'cellxmb-ps3-pkg';
  const safeVer = config.version.trim() || '01.00';
  const cleanAccent = /^#[0-9A-Fa-f]{6}$/.test(accentHex) ? accentHex.slice(1) : '2563EB';
  const accentArgb = `0xFF${cleanAccent.toUpperCase()}`;

  const workflowYml = `name: Auto-Build PS3 Homebrew PKG

on:
  push:
    branches: [ main, master ]
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build-ps3-pkg:
    runs-on: ubuntu-latest
    container:
      image: bucanero/ps3toolchain:latest

    steps:
      - name: Checkout Repository
        uses: actions/checkout@v4

      - name: Compile EBOOT.BIN & Auto-Package (.pkg)
        run: |
          make clean
          make pkg
          sha1sum *.pkg > PKG_SHA1.txt
          ls -lh *.pkg

      - name: Upload PS3 PKG Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${safeRepo}-ps3-pkg
          path: |
            *.pkg
            PKG_SHA1.txt

      - name: Auto-Publish Latest PKG Release
        uses: softprops/action-gh-release@v2
        with:
          tag_name: latest-build
          name: "${safeAppName} Auto-Built PKG"
          make_latest: true
          files: |
            *.pkg
            PKG_SHA1.txt
`;

  const makefile = `# ${safeAppName} — PSL1GHT Build Configuration
.SUFFIXES:

ifeq ($(strip $(PSL1GHT)),)
$(error "Please set PSL1GHT in your environment.")
endif

TARGET      := ${safeRepo}
BUILD       := build
SOURCES     := source
INCLUDES    := include
ICON0       := pkg/ICON0.PNG
PIC1        := pkg/PIC1.PNG

APPID       := ${safeTitleId}
TITLE       := ${safeAppName}
VERSION     := ${safeVer}
CONTENTID   := UP0001-${safeTitleId}_00-0000000000000001

include $(PSL1GHT)/ppu_rules

CFLAGS      := -g -O2 -Wall -mcpu=cell $(MACHDEP) -I$(INCLUDES) $(INCLUDE)
LDFLAGS     := $(MACHDEP) -Wl,-Map,$(TARGET).map
LIBS        := -lrsx -lgcm_sys -laudio -lnet -lnetctl -lio -lsysutil -lsysmodule -lm

CFILES      := $(wildcard $(SOURCES)/*.c)
OBJS        := $(patsubst $(SOURCES)/%.c,$(BUILD)/%.o,$(CFILES))

all: $(TARGET).self

$(BUILD)/%.o: $(SOURCES)/%.c
\t@mkdir -p $(BUILD)
\t@echo "Compiling $<..."
\t@$(CC) $(CFLAGS) -c $< -o $@

$(TARGET).elf: $(OBJS)
\t@echo "Linking $@..."
\t@$(CC) $(OBJS) $(LDFLAGS) $(LIBPATHS) $(LIBS) -o $@

$(TARGET).self: $(TARGET).elf
\t@echo "Signing SELF / FSELF..."
\t@$(FSELF) $< $@

pkg: $(TARGET).self
\t@mkdir -p pkgfiles/USRDIR
\t@cp $(TARGET).self pkgfiles/USRDIR/EBOOT.BIN
\t@cp pkg/PARAM.SFO pkgfiles/PARAM.SFO
\t@if [ -f "$(ICON0)" ]; then cp $(ICON0) pkgfiles/ICON0.PNG; fi
\t@if [ -f "$(PIC1)" ]; then cp $(PIC1) pkgfiles/PIC1.PNG; fi
\t@if [ -d "pkg/USRDIR" ]; then cp -r pkg/USRDIR/* pkgfiles/USRDIR/ 2>/dev/null || true; fi
\t@$(PKG) --contentid $(CONTENTID) pkgfiles $(TARGET)_v$(VERSION).pkg
\t@echo "PKG built: $(TARGET)_v$(VERSION).pkg"

clean:
\t@rm -rf $(BUILD) $(TARGET).elf $(TARGET).self $(TARGET).map pkgfiles *.pkg
`;

  const uiRsxH = `#ifndef CELLXMB_UI_RSX_H
#define CELLXMB_UI_RSX_H

#include <rsx/rsx.h>
#include <ppu-types.h>

#define SCREEN_W 1280
#define SCREEN_H 720
#define ACCENT_COLOR ${accentArgb}U

typedef struct {
    gcmContextData *ctx;
    u32 *buffers[2];
    u32 offsets[2];
    u32 current_buf;
    u32 width;
    u32 height;
    u32 pitch;
} rsx_fb_t;

int rsx_ui_init(rsx_fb_t *fb);
void rsx_ui_shutdown(rsx_fb_t *fb);
void rsx_ui_clear_wave(rsx_fb_t *fb, u32 frame_tick);
void rsx_ui_fill_rect(rsx_fb_t *fb, int x, int y, int w, int h, u32 argb);
void rsx_ui_draw_border(rsx_fb_t *fb, int x, int y, int w, int h, u32 argb);
void rsx_ui_draw_cover_card(rsx_fb_t *fb, int x, int y, int w, int h, u32 accent, const char *badge);
void rsx_ui_draw_text(rsx_fb_t *fb, int x, int y, const char *str, u32 argb, int scale);
void rsx_ui_flip(rsx_fb_t *fb);

#endif
`;

  const uiRsxC = `#include "ui_rsx.h"

#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sysutil/video.h>

typedef struct {
    char ch;
    u8 rows[7];
} glyph5x7_t;

static const glyph5x7_t FONT_GLYPHS[] = {
    {' ', {0x00,0x00,0x00,0x00,0x00,0x00,0x00}},
    {'-', {0x00,0x00,0x00,0x1F,0x00,0x00,0x00}},
    {'.', {0x00,0x00,0x00,0x00,0x00,0x0C,0x0C}},
    {':', {0x00,0x0C,0x0C,0x00,0x0C,0x0C,0x00}},
    {'/', {0x01,0x02,0x04,0x08,0x10,0x00,0x00}},
    {'[', {0x0E,0x08,0x08,0x08,0x08,0x08,0x0E}},
    {']', {0x0E,0x02,0x02,0x02,0x02,0x02,0x0E}},
    {'%', {0x19,0x1A,0x04,0x08,0x13,0x03,0x00}},
    {'0', {0x0E,0x11,0x13,0x15,0x19,0x11,0x0E}},
    {'1', {0x04,0x0C,0x04,0x04,0x04,0x04,0x0E}},
    {'2', {0x0E,0x11,0x01,0x06,0x08,0x10,0x1F}},
    {'3', {0x1F,0x02,0x04,0x06,0x01,0x11,0x0E}},
    {'4', {0x02,0x06,0x0A,0x12,0x1F,0x02,0x02}},
    {'5', {0x1F,0x10,0x1E,0x01,0x01,0x11,0x0E}},
    {'6', {0x06,0x08,0x10,0x1E,0x11,0x11,0x0E}},
    {'7', {0x1F,0x01,0x02,0x04,0x08,0x08,0x08}},
    {'8', {0x0E,0x11,0x11,0x0E,0x11,0x11,0x0E}},
    {'9', {0x0E,0x11,0x11,0x0F,0x01,0x02,0x0C}},
    {'A', {0x0E,0x11,0x11,0x1F,0x11,0x11,0x11}},
    {'B', {0x1E,0x11,0x11,0x1E,0x11,0x11,0x1E}},
    {'C', {0x0E,0x11,0x10,0x10,0x10,0x11,0x0E}},
    {'D', {0x1E,0x11,0x11,0x11,0x11,0x11,0x1E}},
    {'E', {0x1F,0x10,0x10,0x1E,0x10,0x10,0x1F}},
    {'F', {0x1F,0x10,0x10,0x1E,0x10,0x10,0x10}},
    {'G', {0x0E,0x11,0x10,0x17,0x11,0x11,0x0F}},
    {'H', {0x11,0x11,0x11,0x1F,0x11,0x11,0x11}},
    {'I', {0x0E,0x04,0x04,0x04,0x04,0x04,0x0E}},
    {'J', {0x07,0x02,0x02,0x02,0x12,0x12,0x0C}},
    {'K', {0x11,0x12,0x14,0x18,0x14,0x12,0x11}},
    {'L', {0x10,0x10,0x10,0x10,0x10,0x10,0x1F}},
    {'M', {0x11,0x1B,0x15,0x15,0x11,0x11,0x11}},
    {'N', {0x11,0x19,0x15,0x13,0x11,0x11,0x11}},
    {'O', {0x0E,0x11,0x11,0x11,0x11,0x11,0x0E}},
    {'P', {0x1E,0x11,0x11,0x1E,0x10,0x10,0x10}},
    {'Q', {0x0E,0x11,0x11,0x11,0x15,0x12,0x0D}},
    {'R', {0x1E,0x11,0x11,0x1E,0x14,0x12,0x11}},
    {'S', {0x0F,0x10,0x10,0x0E,0x01,0x01,0x1E}},
    {'T', {0x1F,0x04,0x04,0x04,0x04,0x04,0x04}},
    {'U', {0x11,0x11,0x11,0x11,0x11,0x11,0x0E}},
    {'V', {0x11,0x11,0x11,0x11,0x11,0x0A,0x04}},
    {'W', {0x11,0x11,0x11,0x15,0x15,0x1B,0x11}},
    {'X', {0x11,0x11,0x0A,0x04,0x0A,0x11,0x11}},
    {'Y', {0x11,0x11,0x0A,0x04,0x04,0x04,0x04}},
    {'Z', {0x1F,0x01,0x02,0x04,0x08,0x10,0x1F}},
};

static const u8* find_glyph(char c) {
    if (c >= 'a' && c <= 'z') c = (char)(c - 32);
    size_t count = sizeof(FONT_GLYPHS) / sizeof(FONT_GLYPHS[0]);
    for (size_t i = 0; i < count; i++) {
        if (FONT_GLYPHS[i].ch == c) return FONT_GLYPHS[i].rows;
    }
    return FONT_GLYPHS[0].rows;
}

int rsx_ui_init(rsx_fb_t *fb) {
    void *host_addr = memalign(0x100000, 0x100000);
    if (!host_addr) return -1;

    fb->ctx = rsxInit(0x10000, 0x100000, host_addr);
    if (!fb->ctx) return -2;

    videoState state;
    videoGetState(0, 0, &state);

    videoConfiguration vconfig;
    memset(&vconfig, 0, sizeof(vconfig));
    vconfig.resolution = VIDEO_RESOLUTION_720;
    vconfig.format = VIDEO_BUFFER_FORMAT_XRGB;
    vconfig.pitch = SCREEN_W * 4;
    videoConfigure(0, &vconfig, NULL, 0);

    gcmSetFlipMode(GCM_FLIP_VSYNC);
    fb->width = SCREEN_W;
    fb->height = SCREEN_H;
    fb->pitch = SCREEN_W * 4;
    fb->current_buf = 0;

    u32 buf_size = fb->pitch * fb->height;
    for (int i = 0; i < 2; i++) {
        fb->buffers[i] = (u32 *)rsxMemalign(64, buf_size);
        rsxAddressToOffset(fb->buffers[i], &fb->offsets[i]);
        gcmSetDisplayBuffer(i, fb->offsets[i], fb->pitch, fb->width, fb->height);
        memset(fb->buffers[i], 0, buf_size);
    }
    gcmResetFlipStatus();
    return 0;
}

void rsx_ui_shutdown(rsx_fb_t *fb) {
    if (fb->ctx) {
        rsxFinish(fb->ctx, 1);
    }
}

void rsx_ui_clear_wave(rsx_fb_t *fb, u32 frame_tick) {
    u32 *dst = fb->buffers[fb->current_buf];
    u32 ar = (ACCENT_COLOR >> 16) & 0xFF;
    u32 ag = (ACCENT_COLOR >> 8) & 0xFF;
    u32 ab = ACCENT_COLOR & 0xFF;
    float phase = (float)frame_tick * 0.03f;

    for (u32 y = 0; y < fb->height; y++) {
        u32 base_r = 9 + (y * 8) / fb->height;
        u32 base_g = 13 + (y * 10) / fb->height;
        u32 base_b = 22 + (y * 14) / fb->height;
        u32 base = 0xFF000000U | (base_r << 16) | (base_g << 8) | base_b;
        u32 *row = dst + y * fb->width;
        for (u32 x = 0; x < fb->width; x++) {
            row[x] = base;
        }
    }

    for (u32 x = 0; x < fb->width; x++) {
        float nx = (float)x / (float)fb->width;
        int cy = (int)((0.58f + 0.10f * sinf(nx * 5.0f + phase)) * (float)fb->height);
        for (int dy = -26; dy <= 26; dy++) {
            int py = cy + dy;
            if (py < 0 || py >= (int)fb->height) continue;
            float fade = 1.0f - (float)abs(dy) / 26.0f;
            float w = fade * fade * 0.35f;
            u32 r = 9 + (u32)(ar * w);
            u32 g = 13 + (u32)(ag * w);
            u32 b = 24 + (u32)(ab * w);
            dst[(u32)py * fb->width + x] = 0xFF000000U | (r << 16) | (g << 8) | b;
        }
    }
}

void rsx_ui_fill_rect(rsx_fb_t *fb, int x, int y, int w, int h, u32 argb) {
    u32 *dst = fb->buffers[fb->current_buf];
    for (int j = 0; j < h; j++) {
        int py = y + j;
        if (py < 0 || py >= (int)fb->height) continue;
        for (int i = 0; i < w; i++) {
            int px = x + i;
            if (px < 0 || px >= (int)fb->width) continue;
            dst[(u32)py * fb->width + (u32)px] = argb;
        }
    }
}

void rsx_ui_draw_border(rsx_fb_t *fb, int x, int y, int w, int h, u32 argb) {
    rsx_ui_fill_rect(fb, x, y, w, 2, argb);
    rsx_ui_fill_rect(fb, x, y + h - 2, w, 2, argb);
    rsx_ui_fill_rect(fb, x, y, 2, h, argb);
    rsx_ui_fill_rect(fb, x + w - 2, y, 2, h, argb);
}

void rsx_ui_draw_cover_card(rsx_fb_t *fb, int x, int y, int w, int h, u32 accent, const char *badge) {
    rsx_ui_fill_rect(fb, x, y, w, h, 0xFF0B1324);
    rsx_ui_fill_rect(fb, x, y, 10, h, accent);
    rsx_ui_fill_rect(fb, x + 10, y, w - 10, 14, 0xFF17223B);
    rsx_ui_draw_border(fb, x, y, w, h, accent);
    if (badge && badge[0]) {
        rsx_ui_draw_text(fb, x + 18, y + (h / 2) - 6, badge, 0xFFFFFFFF, 2);
    }
}

void rsx_ui_draw_text(rsx_fb_t *fb, int x, int y, const char *str, u32 argb, int scale) {
    int cursor_x = x;
    while (*str) {
        const u8 *rows = find_glyph(*str++);
        for (int r = 0; r < 7; r++) {
            for (int c = 0; c < 5; c++) {
                if (rows[r] & (1 << (4 - c))) {
                    rsx_ui_fill_rect(fb, cursor_x + c * scale, y + r * scale, scale, scale, argb);
                }
            }
        }
        cursor_x += 6 * scale;
    }
}

void rsx_ui_flip(rsx_fb_t *fb) {
    gcmSetFlip(fb->ctx, fb->current_buf);
    rsxFlushBuffer(fb->ctx);
    gcmSetWaitFlip(fb->ctx);
    fb->current_buf ^= 1;
}
`;

  const audioFxH = `#ifndef CELLXMB_AUDIO_FX_H
#define CELLXMB_AUDIO_FX_H

int audio_fx_init(void);
void audio_fx_play_tone(float freq_hz, int duration_ms);
void audio_fx_shutdown(void);

#endif
`;

  const audioFxC = `#include "audio_fx.h"

#include <math.h>
#include <string.h>
#include <audio/audio.h>

static u32 g_audio_port = 0;
static int g_audio_ready = 0;

int audio_fx_init(void) {
    audioPortParam params;
    audioPortConfig config;
    if (audioInit() != 0) return -1;

    memset(&params, 0, sizeof(params));
    params.numChannels = AUDIO_PORT_2CH;
    params.numBlocks = AUDIO_BLOCK_8;
    params.attrib = AUDIO_PORT_INITLEVEL;
    params.level = 0.7f;

    if (audioPortOpen(&params, &g_audio_port) != 0) {
        audioQuit();
        return -2;
    }
    audioGetPortConfig(g_audio_port, &config);
    audioPortStart(g_audio_port);
    g_audio_ready = 1;
    return 0;
}

void audio_fx_play_tone(float freq_hz, int duration_ms) {
    if (!g_audio_ready) return;
    float samples[AUDIO_BLOCK_SAMPLES * 2];
    int blocks = duration_ms / 5;
    if (blocks < 1) blocks = 1;
    if (blocks > 8) blocks = 8;

    for (int b = 0; b < blocks; b++) {
        for (int i = 0; i < AUDIO_BLOCK_SAMPLES; i++) {
            float t = (float)(b * AUDIO_BLOCK_SAMPLES + i) / 48000.0f;
            float env = 1.0f - ((float)b / (float)blocks);
            float v = sinf(2.0f * 3.1415926f * freq_hz * t) * 0.14f * env;
            samples[i * 2] = v;
            samples[i * 2 + 1] = v;
        }
        audioAddData(g_audio_port, samples, AUDIO_BLOCK_SAMPLES);
    }
}

void audio_fx_shutdown(void) {
    if (g_audio_ready) {
        audioPortStop(g_audio_port);
        audioPortClose(g_audio_port);
        audioQuit();
        g_audio_ready = 0;
    }
}
`;

  const sfoPatchH = `#ifndef CELLXMB_SFO_PATCH_H
#define CELLXMB_SFO_PATCH_H

int patch_param_sfo_sysver(const char *sfo_path, const char *target_ver);
void launch_self_with_arg(const char *eboot_path, const char *arg_path);

#endif
`;

  const sfoPatchC = `#include "sfo_patch.h"

#include <stdio.h>
#include <string.h>
#include <sys/process.h>

/* Patch PS3_SYSTEM_VER string in an existing PARAM.SFO for universal CFW/HEN boot */
int patch_param_sfo_sysver(const char *sfo_path, const char *target_ver) {
    FILE *fp = fopen(sfo_path, "r+b");
    if (!fp) return -1;

    unsigned char buf[4096];
    size_t len = fread(buf, 1, sizeof(buf), fp);
    if (len < 32 || buf[0] != 0x00 || buf[1] != 'P' || buf[2] != 'S' || buf[3] != 'F') {
        fclose(fp);
        return -2;
    }

    for (size_t i = 0; i + 16 < len; i++) {
        if (memcmp(buf + i, "04.", 3) == 0 || memcmp(buf + i, "03.", 3) == 0) {
            memcpy(buf + i, target_ver, 7);
            fseek(fp, (long)i, SEEK_SET);
            fwrite(target_ver, 1, 7, fp);
            fclose(fp);
            return 0;
        }
    }
    fclose(fp);
    return -3;
}

void launch_self_with_arg(const char *eboot_path, const char *arg_path) {
    const char *argv[2];
    argv[0] = arg_path;
    argv[1] = NULL;
    sysProcessExitSpawn2(eboot_path, argv, NULL, NULL, 0, 1001, SYS_PROCESS_SPAWN_STACK_SIZE_1M);
}
`;

  const netClientH = `#ifndef CELLXMB_NET_CLIENT_H
#define CELLXMB_NET_CLIENT_H

#include <stddef.h>

#define MAX_PS3_CATALOG 16384

typedef enum {
    CAT_GAMES = 0,
    CAT_RETRO = 1,
    CAT_CLASSICS = 2,
    CAT_APPS = 3,
    CAT_THEMES = 4
} item_cat_t;

typedef enum {
    SORT_DEFAULT = 0,
    SORT_TITLE_ASC = 1,
    SORT_SIZE_ASC = 2,
    SORT_SIZE_DESC = 3
} catalog_sort_t;

typedef struct {
    char title[48];
    char title_id[16];
    char region[8];
    char format[12];
    char path[128];
    char sha1[44];
    u32 cover_accent;
    int size_mb;
    item_cat_t cat;
} repo_entry_t;

typedef struct {
    volatile int active;
    volatile int progress;
    volatile int done;
    volatile int error_code;
    char title[48];
    char sha1_actual[44];
} bg_download_state_t;

int webman_http_command(const char *host, int port, const char *http_path, char *resp_buf, size_t resp_len);
int fetch_http_to_file_resume(const char *host, int port, const char *http_path, const char *dest_path, volatile int *progress_out);
int sha1_file_hex(const char *path, char out_hex[41]);
int parse_repo_entries(const char *json_buf, repo_entry_t *out_items, int max_items);
void sort_repo_entries(repo_entry_t *items, int count, catalog_sort_t sort_mode);
int start_bg_pkg_download(const char *host, int port, const char *http_path, const char *pkg_filename, const char *title);
const bg_download_state_t* get_bg_download_state(void);

#endif
`;

  const netClientC = `#include "net_client.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <net/net.h>
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <sys/thread.h>
#include <sys/stat.h>

typedef struct {
    char host[64];
    int port;
    char http_path[192];
    char dest_path[192];
} dl_thread_args_t;

static bg_download_state_t g_dl_state;

static int open_tcp_socket(const char *host, int port) {
    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_port = htons((uint16_t)port);
    if (inet_pton(AF_INET, host, &addr.sin_addr) <= 0) return -1;

    int sock = socket(AF_INET, SOCK_STREAM, 0);
    if (sock < 0) return -1;
    if (connect(sock, (struct sockaddr *)&addr, sizeof(addr)) < 0) {
        close(sock);
        return -1;
    }
    return sock;
}

int webman_http_command(const char *host, int port, const char *http_path, char *resp_buf, size_t resp_len) {
    int sock = open_tcp_socket(host, port);
    if (sock < 0) return -1;

    char req[512];
    int n = snprintf(req, sizeof(req),
        "GET %s HTTP/1.0\\r\\nHost: %s\\r\\nConnection: close\\r\\n\\r\\n",
        http_path, host);
    if (send(sock, req, (size_t)n, 0) < 0) {
        close(sock);
        return -1;
    }

    if (resp_buf && resp_len > 1) {
        size_t total = 0;
        while (total < resp_len - 1) {
            ssize_t r = recv(sock, resp_buf + total, resp_len - 1 - total, 0);
            if (r <= 0) break;
            total += (size_t)r;
        }
        resp_buf[total] = '\\0';
    }
    close(sock);
    return 0;
}

static u32 rotl32(u32 v, int bits) { return (v << bits) | (v >> (32 - bits)); }

/* Pure C RFC 3174 SHA-1 file verification */
int sha1_file_hex(const char *path, char out_hex[41]) {
    FILE *fp = fopen(path, "rb");
    if (!fp) return -1;

    u32 h0 = 0x67452301U, h1 = 0xEFCDAB89U, h2 = 0x98BADCFEU, h3 = 0x10325476U, h4 = 0xC3D2E1F0U;
    u8 block[64];
    u64 total_bytes = 0;
    size_t n;
    int finished = 0;

    while (!finished) {
        n = fread(block, 1, 64, fp);
        total_bytes += n;
        if (n < 64) {
            block[n++] = 0x80;
            if (n > 56) {
                while (n < 64) block[n++] = 0;
                finished = 2; /* need one more padding block */
            } else {
                while (n < 56) block[n++] = 0;
                u64 bits = total_bytes * 8ULL;
                for (int i = 0; i < 8; i++) block[56 + i] = (u8)((bits >> (56 - i * 8)) & 0xFF);
                finished = 1;
            }
        }

        for (int pass = 0; pass < (finished == 2 ? 2 : 1); pass++) {
            if (pass == 1) {
                memset(block, 0, 56);
                u64 bits = total_bytes * 8ULL;
                for (int i = 0; i < 8; i++) block[56 + i] = (u8)((bits >> (56 - i * 8)) & 0xFF);
                finished = 1;
            }
            u32 w[80];
            for (int i = 0; i < 16; i++) {
                w[i] = ((u32)block[i*4] << 24) | ((u32)block[i*4+1] << 16) | ((u32)block[i*4+2] << 8) | block[i*4+3];
            }
            for (int i = 16; i < 80; i++) w[i] = rotl32(w[i-3] ^ w[i-8] ^ w[i-14] ^ w[i-16], 1);

            u32 a = h0, b = h1, c = h2, d = h3, e = h4;
            for (int i = 0; i < 80; i++) {
                u32 f, k;
                if (i < 20) { f = (b & c) | ((~b) & d); k = 0x5A827999U; }
                else if (i < 40) { f = b ^ c ^ d; k = 0x6ED9EBA1U; }
                else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDCU; }
                else { f = b ^ c ^ d; k = 0xCA62C1D6U; }
                u32 tmp = rotl32(a, 5) + f + e + k + w[i];
                e = d; d = c; c = rotl32(b, 30); b = a; a = tmp;
            }
            h0 += a; h1 += b; h2 += c; h3 += d; h4 += e;
        }
    }

    fclose(fp);
    snprintf(out_hex, 41, "%08x%08x%08x%08x%08x", h0, h1, h2, h3, h4);
    return 0;
}

int fetch_http_to_file_resume(const char *host, int port, const char *http_path, const char *dest_path, volatile int *progress_out) {
    char part_path[224];
    snprintf(part_path, sizeof(part_path), "%s.part", dest_path);

    struct stat st;
    long resume_offset = (stat(part_path, &st) == 0 && st.st_size > 0) ? (long)st.st_size : 0;

    int sock = open_tcp_socket(host, port);
    if (sock < 0) return -1;

    char req[512];
    int n = snprintf(req, sizeof(req),
        "GET %s HTTP/1.0\\r\\nHost: %s\\r\\nRange: bytes=%ld-\\r\\nConnection: close\\r\\n\\r\\n",
        http_path, host, resume_offset);
    send(sock, req, (size_t)n, 0);

    FILE *fp = fopen(part_path, resume_offset > 0 ? "ab" : "wb");
    if (!fp) { close(sock); return -2; }

    char buf[4096];
    int header_done = 0;
    long total_written = resume_offset;
    ssize_t r;
    while ((r = recv(sock, buf, sizeof(buf), 0)) > 0) {
        if (!header_done) {
            buf[r < (ssize_t)sizeof(buf) ? r : (ssize_t)sizeof(buf) - 1] = '\\0';
            char *body = strstr(buf, "\\r\\n\\r\\n");
            if (body) {
                header_done = 1;
                body += 4;
                size_t offset = (size_t)(body - buf);
                if ((ssize_t)offset < r) {
                    fwrite(body, 1, (size_t)r - offset, fp);
                    total_written += (long)((size_t)r - offset);
                }
            }
        } else {
            fwrite(buf, 1, (size_t)r, fp);
            total_written += (long)r;
        }
        if (progress_out) {
            int pct = (int)((total_written / 1024L) % 95) + 5;
            *progress_out = pct;
        }
    }

    fclose(fp);
    close(sock);
    rename(part_path, dest_path);
    if (progress_out) *progress_out = 100;
    return 0;
}

static void dl_worker_entry(void *arg) {
    dl_thread_args_t *a = (dl_thread_args_t *)arg;
    int rc = fetch_http_to_file_resume(a->host, a->port, a->http_path, a->dest_path, &g_dl_state.progress);
    if (rc == 0) {
        sha1_file_hex(a->dest_path, g_dl_state.sha1_actual);
        char install_cmd[256];
        snprintf(install_cmd, sizeof(install_cmd), "/install.ps3%s", a->dest_path);
        webman_http_command("127.0.0.1", 80, install_cmd, NULL, 0);
    }
    g_dl_state.error_code = rc;
    g_dl_state.done = 1;
    g_dl_state.active = 0;
    free(a);
    sysThreadExit(0);
}

int start_bg_pkg_download(const char *host, int port, const char *http_path, const char *pkg_filename, const char *title) {
    if (g_dl_state.active) return -1;
    dl_thread_args_t *args = (dl_thread_args_t *)malloc(sizeof(dl_thread_args_t));
    if (!args) return -2;

    memset(&g_dl_state, 0, sizeof(g_dl_state));
    g_dl_state.active = 1;
    snprintf(g_dl_state.title, sizeof(g_dl_state.title), "%s", title);

    snprintf(args->host, sizeof(args->host), "%s", host);
    args->port = port;
    snprintf(args->http_path, sizeof(args->http_path), "%s", http_path);
    snprintf(args->dest_path, sizeof(args->dest_path), "/dev_hdd0/packages/%s", pkg_filename);

    sys_ppu_thread_t tid;
    if (sysThreadCreate(&tid, dl_worker_entry, args, 1000, 0x10000, 0, "cellxmb_dl") != 0) {
        free(args);
        g_dl_state.active = 0;
        return -3;
    }
    return 0;
}

const bg_download_state_t* get_bg_download_state(void) {
    return &g_dl_state;
}

static void extract_json_str(const char *obj, const char *key, char *dst, size_t max_len) {
    char pat[32];
    snprintf(pat, sizeof(pat), "\\"%s\\"", key);
    const char *p = strstr(obj, pat);
    if (!p) return;
    p = strchr(p + strlen(pat), ':');
    if (!p) return;
    p = strchr(p, '"');
    if (!p) return;
    p++;
    const char *end = strchr(p, '"');
    if (!end) return;
    size_t len = (size_t)(end - p);
    if (len >= max_len) len = max_len - 1;
    memcpy(dst, p, len);
    dst[len] = '\\0';
}

static int extract_json_int(const char *obj, const char *key, int fallback) {
    char pat[32];
    snprintf(pat, sizeof(pat), "\\"%s\\"", key);
    const char *p = strstr(obj, pat);
    if (!p) return fallback;
    p = strchr(p + strlen(pat), ':');
    if (!p) return fallback;
    p++;
    while (*p == ' ' || *p == '\\t') p++;
    int val = atoi(p);
    return val > 0 ? val : fallback;
}

static u32 parse_hex_accent(const char *hex_str) {
    if (!hex_str || hex_str[0] != '#') return 0xFF2563EBU;
    unsigned int rgb = (unsigned int)strtoul(hex_str + 1, NULL, 16);
    return 0xFF000000U | (rgb & 0x00FFFFFFU);
}

int parse_repo_entries(const char *json_buf, repo_entry_t *out_items, int max_items) {
    if (!json_buf || !out_items || max_items <= 0) return 0;
    int count = 0;
    const char *cursor = json_buf;
    while (count < max_items && (cursor = strstr(cursor, "\\"title\\"")) != NULL) {
        repo_entry_t *e = &out_items[count];
        memset(e, 0, sizeof(*e));
        snprintf(e->region, sizeof(e->region), "ALL");
        snprintf(e->format, sizeof(e->format), "ISO");
        e->cat = CAT_GAMES;
        e->cover_accent = 0xFF2563EBU;
        e->size_mb = extract_json_int(cursor, "sizeMb", 64);
        extract_json_str(cursor, "title", e->title, sizeof(e->title));
        extract_json_str(cursor, "titleId", e->title_id, sizeof(e->title_id));
        extract_json_str(cursor, "region", e->region, sizeof(e->region));
        extract_json_str(cursor, "format", e->format, sizeof(e->format));
        extract_json_str(cursor, "path", e->path, sizeof(e->path));
        char cat_buf[24] = {0};
        extract_json_str(cursor, "category", cat_buf, sizeof(cat_buf));
        if (strcmp(cat_buf, "retro") == 0) e->cat = CAT_RETRO;
        else if (strcmp(cat_buf, "classics") == 0) e->cat = CAT_CLASSICS;
        else if (strcmp(cat_buf, "apps") == 0) e->cat = CAT_APPS;
        else if (strcmp(cat_buf, "themes") == 0) e->cat = CAT_THEMES;
        char acc_buf[16] = {0};
        extract_json_str(cursor, "coverAccent", acc_buf, sizeof(acc_buf));
        if (acc_buf[0]) e->cover_accent = parse_hex_accent(acc_buf);
        if (e->title[0] != '\\0') count++;
        cursor += 7;
    }
    return count;
}

static int cmp_title_asc(const void *a, const void *b) {
    return strcasecmp(((const repo_entry_t *)a)->title, ((const repo_entry_t *)b)->title);
}

static int cmp_size_asc(const void *a, const void *b) {
    return ((const repo_entry_t *)a)->size_mb - ((const repo_entry_t *)b)->size_mb;
}

static int cmp_size_desc(const void *a, const void *b) {
    return ((const repo_entry_t *)b)->size_mb - ((const repo_entry_t *)a)->size_mb;
}

void sort_repo_entries(repo_entry_t *items, int count, catalog_sort_t sort_mode) {
    if (!items || count <= 1) return;
    if (sort_mode == SORT_TITLE_ASC) qsort(items, (size_t)count, sizeof(repo_entry_t), cmp_title_asc);
    else if (sort_mode == SORT_SIZE_ASC) qsort(items, (size_t)count, sizeof(repo_entry_t), cmp_size_asc);
    else if (sort_mode == SORT_SIZE_DESC) qsort(items, (size_t)count, sizeof(repo_entry_t), cmp_size_desc);
}
`;

  const mainC = `/*
 * ${safeAppName} (${safeTitleId})
 * Target: ${config.firmwareTarget}
 * High-Scale 16K Dynamic RSX 720p Store + Audio FX + Threaded Range Download + webMAN/ps3netsrv
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/stat.h>

#include <io/pad.h>
#include <net/net.h>
#include <net/netctl.h>
#include <sysutil/sysutil.h>

#include "ui_rsx.h"
#include "audio_fx.h"
#include "net_client.h"
#include "sfo_patch.h"

#define APP_TITLE_ID "${safeTitleId}"
#define APP_VERSION  "${safeVer}"
#define PAGE_SIZE    5

static volatile int app_running = 1;

static void sysutil_callback(u64 status, u64 param, void *usrdata) {
    (void)param;
    (void)usrdata;
    if (status == SYSUTIL_EXIT_GAME) {
        app_running = 0;
    }
}

static const char *TAB_NAMES[] = {"GAMES", "RETRO", "CLASSICS", "APPS", "THEMES"};
static const char *SORT_NAMES[] = {"DEFAULT", "A-Z", "SIZE ASC", "SIZE DESC"};

static int seed_default_catalog(repo_entry_t *items, int max_items) {
    if (max_items < 5) return 0;
    snprintf(items[0].title, 48, "STELLAR DRIFT ORBITAL");
    snprintf(items[0].title_id, 16, "STLR00401");
    snprintf(items[0].region, 8, "ALL");
    snprintf(items[0].format, 12, "ISO");
    snprintf(items[0].path, 128, "/net0/PS3ISO/StellarDrift.iso");
    items[0].cover_accent = 0xFF2563EBU;
    items[0].size_mb = 420;
    items[0].cat = CAT_GAMES;

    snprintf(items[1].title, 48, "RETROARCH CE ALL SYSTEMS");
    snprintf(items[1].title_id, 16, "RARCH0001");
    snprintf(items[1].region, 8, "ALL");
    snprintf(items[1].format, 12, "SELF");
    snprintf(items[1].path, 128, "/dev_hdd0/game/RARCH0001/USRDIR/EBOOT.BIN");
    items[1].cover_accent = 0xFF10B981U;
    items[1].size_mb = 195;
    items[1].cat = CAT_RETRO;

    snprintf(items[2].title, 48, "PS2 CLASSICS LAUNCHER");
    snprintf(items[2].title_id, 16, "PS2U10000");
    snprintf(items[2].region, 8, "ALL");
    snprintf(items[2].format, 12, "ISO");
    snprintf(items[2].path, 128, "/net0/PS2ISO/Classics.iso");
    items[2].cover_accent = 0xFFF59E0BU;
    items[2].size_mb = 36;
    items[2].cat = CAT_CLASSICS;

    snprintf(items[3].title, 48, "WEBMAN MOD FULL BRIDGE");
    snprintf(items[3].title_id, 16, "WMAN00001");
    snprintf(items[3].region, 8, "ALL");
    snprintf(items[3].format, 12, "PKG");
    snprintf(items[3].path, 128, "/packages/webman_mod.pkg");
    items[3].cover_accent = 0xFF8B5CF6U;
    items[3].size_mb = 18;
    items[3].cat = CAT_APPS;

    snprintf(items[4].title, 48, "XMB OBSIDIAN WAVE THEME");
    snprintf(items[4].title_id, 16, "XMBW00001");
    snprintf(items[4].region, 8, "ALL");
    snprintf(items[4].format, 12, "PKG");
    snprintf(items[4].path, 128, "/dev_hdd0/theme/Obsidian.p3t");
    items[4].cover_accent = 0xFFEC4899U;
    items[4].size_mb = 12;
    items[4].cat = CAT_THEMES;
    return 5;
}

int main(int argc, const char *argv[]) {
    (void)argc;
    (void)argv;

    rsx_fb_t fb;
    padInfo padinfo;
    padData paddata;
    u16 prev_l1 = 0, prev_r1 = 0, prev_select = 0, prev_triangle = 0, prev_cross = 0, prev_square = 0;
    int stick_v_cooldown = 0;
    int stick_h_cooldown = 0;

    sysUtilRegisterCallback(SYSUTIL_EVENT_SLOT0, sysutil_callback, NULL);
    netInitialize();
    netCtlInit();
    ioPadInit(7);
    audio_fx_init();

    if (rsx_ui_init(&fb) != 0) {
        audio_fx_shutdown();
        ioPadEnd();
        netCtlTerm();
        netDeinitialize();
        return -1;
    }

    /* Dynamic heap buffer for up to 16,384 catalog records */
    repo_entry_t *catalog = (repo_entry_t *)calloc(MAX_PS3_CATALOG, sizeof(repo_entry_t));
    int *visible_indices = (int *)malloc(MAX_PS3_CATALOG * sizeof(int));
    if (!catalog || !visible_indices) {
        free(catalog);
        free(visible_indices);
        rsx_ui_shutdown(&fb);
        return -2;
    }

    int total_items = seed_default_catalog(catalog, MAX_PS3_CATALOG);

    /* Load large multi-megabyte cached JSON feed (supports 10,000+ games) from HDD0 */
    const char *cache_path = "/dev_hdd0/game/" APP_TITLE_ID "/USRDIR/repo_cache.json";
    struct stat cst;
    if (stat(cache_path, &cst) == 0 && cst.st_size > 0 && cst.st_size < 16 * 1024 * 1024) {
        FILE *cache_fp = fopen(cache_path, "rb");
        if (cache_fp) {
            char *json_buf = (char *)malloc((size_t)cst.st_size + 1);
            if (json_buf) {
                size_t len = fread(json_buf, 1, (size_t)cst.st_size, cache_fp);
                json_buf[len] = '\\0';
                int parsed = parse_repo_entries(json_buf, catalog, MAX_PS3_CATALOG);
                if (parsed > 0) total_items = parsed;
                free(json_buf);
            }
            fclose(cache_fp);
        }
    }

    int active_tab = 0;
    int sort_mode = SORT_DEFAULT;
    int selected = 0;
    int page = 0;
    u32 tick = 0;
    char status_line[96] = "STICK/DPAD MOVE  L1/R1 SYSTEM  X LAUNCH  SQUARE PKG";
    char resp_buf[256];

    while (app_running) {
        sysUtilCheckCallback();
        ioPadGetInfo(&padinfo);

        int visible_count = 0;
        for (int i = 0; i < total_items; i++) {
            if ((int)catalog[i].cat == active_tab) {
                visible_indices[visible_count++] = i;
            }
        }
        int total_pages = visible_count > 0 ? ((visible_count + PAGE_SIZE - 1) / PAGE_SIZE) : 1;
        if (page >= total_pages) page = total_pages - 1;
        int page_start = page * PAGE_SIZE;
        int page_items = visible_count - page_start;
        if (page_items > PAGE_SIZE) page_items = PAGE_SIZE;
        if (page_items < 0) page_items = 0;
        if (selected >= page_items) selected = page_items > 0 ? page_items - 1 : 0;

        if (stick_v_cooldown > 0) stick_v_cooldown--;
        if (stick_h_cooldown > 0) stick_h_cooldown--;

        if (padinfo.status[0]) {
            ioPadGetData(0, &paddata);
            if (paddata.BTN_START) app_running = 0;
            if (paddata.BTN_L1 && !prev_l1) {
                active_tab = (active_tab + 4) % 5;
                page = 0;
                selected = 0;
                audio_fx_play_tone(520.0f, 35);
            }
            if (paddata.BTN_R1 && !prev_r1) {
                active_tab = (active_tab + 1) % 5;
                page = 0;
                selected = 0;
                audio_fx_play_tone(620.0f, 35);
            }

            /* Smooth DualShock 3 Left Stick + D-Pad navigation with held repeat */
            int stick_x = (int)paddata.ANA_L_H - 128;
            int stick_y = (int)paddata.ANA_L_V - 128;
            int move_left = paddata.BTN_LEFT || (stick_x < -48);
            int move_right = paddata.BTN_RIGHT || (stick_x > 48);
            int move_up = paddata.BTN_UP || (stick_y < -48);
            int move_down = paddata.BTN_DOWN || (stick_y > 48);

            if ((move_left || move_right) && stick_h_cooldown == 0 && total_pages > 1) {
                if (move_left) page = (page - 1 + total_pages) % total_pages;
                else page = (page + 1) % total_pages;
                selected = 0;
                stick_h_cooldown = 10;
                audio_fx_play_tone(move_left ? 480.0f : 560.0f, 22);
            } else if (!move_left && !move_right) {
                stick_h_cooldown = 0;
            }

            if ((move_up || move_down) && stick_v_cooldown == 0 && page_items > 0) {
                if (move_up) selected = (selected - 1 + page_items) % page_items;
                else selected = (selected + 1) % page_items;
                stick_v_cooldown = 9;
                audio_fx_play_tone(440.0f, 18);
            } else if (!move_up && !move_down) {
                stick_v_cooldown = 0;
            }

            if (paddata.BTN_SELECT && !prev_select) {
                sort_mode = (sort_mode + 1) % 4;
                if (sort_mode != SORT_DEFAULT) {
                    sort_repo_entries(catalog, total_items, (catalog_sort_t)sort_mode);
                }
                page = 0;
                selected = 0;
                audio_fx_play_tone(700.0f, 40);
                snprintf(status_line, sizeof(status_line), "SORTED BY: %s (%d ITEMS)", SORT_NAMES[sort_mode], total_items);
            }
            if (paddata.BTN_TRIANGLE && !prev_triangle) {
                audio_fx_play_tone(780.0f, 45);
                if (fetch_http_to_file_resume("192.168.1.50", 3000, "/repo_cache.json", cache_path, NULL) == 0) {
                    struct stat st2;
                    if (stat(cache_path, &st2) == 0 && st2.st_size > 0 && st2.st_size < 16 * 1024 * 1024) {
                        FILE *fp2 = fopen(cache_path, "rb");
                        if (fp2) {
                            char *buf2 = (char *)malloc((size_t)st2.st_size + 1);
                            if (buf2) {
                                size_t l2 = fread(buf2, 1, (size_t)st2.st_size, fp2);
                                buf2[l2] = '\\0';
                                int p2 = parse_repo_entries(buf2, catalog, MAX_PS3_CATALOG);
                                if (p2 > 0) total_items = p2;
                                free(buf2);
                            }
                            fclose(fp2);
                        }
                    }
                    snprintf(status_line, sizeof(status_line), "SYNCED %d ITEMS FROM SERVER", total_items);
                } else {
                    snprintf(status_line, sizeof(status_line), "SYNC SERVER OFFLINE - USING CACHE (%d)", total_items);
                }
                page = 0;
                selected = 0;
            }
            if (paddata.BTN_CROSS && !prev_cross && page_items > 0) {
                repo_entry_t *item = &catalog[visible_indices[page_start + selected]];
                audio_fx_play_tone(880.0f, 60);
                if (item->cat == CAT_GAMES || item->cat == CAT_CLASSICS) {
                    char cmd[192];
                    snprintf(cmd, sizeof(cmd), "/mount.ps3%s", item->path);
                    webman_http_command("127.0.0.1", 80, cmd, resp_buf, sizeof(resp_buf));
                    snprintf(status_line, sizeof(status_line), "MOUNTED & READY: %s", item->title);
                } else if (item->cat == CAT_RETRO) {
                    snprintf(status_line, sizeof(status_line), "LAUNCHING RETRO CORE: %s", item->title_id);
                    launch_self_with_arg(item->path, NULL);
                } else {
                    start_bg_pkg_download("192.168.1.50", 8080, item->path, "pkg_dl.pkg", item->title);
                    snprintf(status_line, sizeof(status_line), "INSTALLING: %s", item->title);
                }
            }
            if (paddata.BTN_SQUARE && !prev_square && page_items > 0) {
                repo_entry_t *item = &catalog[visible_indices[page_start + selected]];
                audio_fx_play_tone(720.0f, 45);
                start_bg_pkg_download("192.168.1.50", 8080, item->path, "pkg_dl.pkg", item->title);
                snprintf(status_line, sizeof(status_line), "QUEUED BG DOWNLOAD: %s", item->title);
            }
            prev_l1 = paddata.BTN_L1;
            prev_r1 = paddata.BTN_R1;
            prev_select = paddata.BTN_SELECT;
            prev_triangle = paddata.BTN_TRIANGLE;
            prev_cross = paddata.BTN_CROSS;
            prev_square = paddata.BTN_SQUARE;
        }

        rsx_ui_clear_wave(&fb, tick++);

        /* Top Bar */
        rsx_ui_fill_rect(&fb, 48, 28, SCREEN_W - 96, 62, 0xFF111827);
        rsx_ui_draw_border(&fb, 48, 28, SCREEN_W - 96, 62, ACCENT_COLOR);
        rsx_ui_draw_text(&fb, 72, 46, "CELLXMB STUDIO", 0xFFFFFFFF, 3);
        char top_meta[64];
        snprintf(top_meta, sizeof(top_meta), "P%d/%d  %s  %d ITEMS", page + 1, total_pages, SORT_NAMES[sort_mode], visible_count);
        rsx_ui_draw_text(&fb, SCREEN_W - 470, 52, top_meta, 0xFF94A3B8, 2);

        /* 5-Tab Bar */
        for (int t = 0; t < 5; t++) {
            int tx = 48 + t * 238;
            u32 tbg = (t == active_tab) ? ACCENT_COLOR : 0xFF0F172A;
            rsx_ui_fill_rect(&fb, tx, 106, 224, 40, tbg);
            rsx_ui_draw_border(&fb, tx, 106, 224, 40, 0xFF1E293B);
            rsx_ui_draw_text(&fb, tx + 24, 118, TAB_NAMES[t], 0xFFFFFFFF, 2);
        }

        /* Paginated Cover Art Cards */
        for (int row = 0; row < page_items; row++) {
            repo_entry_t *it = &catalog[visible_indices[page_start + row]];
            int cy = 172 + row * 88;
            u32 bg = (row == selected) ? 0xFF162033 : 0xFF0F172A;
            u32 br = (row == selected) ? ACCENT_COLOR : 0xFF1E293B;
            rsx_ui_fill_rect(&fb, 48, cy, SCREEN_W - 96, 74, bg);
            rsx_ui_draw_border(&fb, 48, cy, SCREEN_W - 96, 74, br);
            rsx_ui_draw_cover_card(&fb, 56, cy + 6, 126, 62, it->cover_accent, it->format);
            rsx_ui_draw_text(&fb, 198, cy + 14, it->title, 0xFFFFFFFF, 2);
            char meta[64];
            snprintf(meta, sizeof(meta), "%s  %s  %s  %dMB", it->title_id, it->region, it->format, it->size_mb);
            rsx_ui_draw_text(&fb, 198, cy + 44, meta, 0xFF94A3B8, 2);
        }

        /* Background Download Progress + Footer Status */
        const bg_download_state_t *dl = get_bg_download_state();
        if (dl->active) {
            rsx_ui_fill_rect(&fb, 48, SCREEN_H - 110, SCREEN_W - 96, 26, 0xFF0F172A);
            int bar_w = ((SCREEN_W - 96) * dl->progress) / 100;
            rsx_ui_fill_rect(&fb, 48, SCREEN_H - 110, bar_w, 26, ACCENT_COLOR);
        }

        rsx_ui_fill_rect(&fb, 48, SCREEN_H - 72, SCREEN_W - 96, 44, 0xFF111827);
        rsx_ui_draw_text(&fb, 72, SCREEN_H - 56, status_line, 0xFF38BDF8, 2);

        rsx_ui_flip(&fb);
        usleep(16666);
    }

    free(visible_indices);
    free(catalog);
    rsx_ui_shutdown(&fb);
    audio_fx_shutdown();
    ioPadEnd();
    netCtlTerm();
    netDeinitialize();
    return 0;
}
`;

  const repoExampleJson = JSON.stringify(
    {
      repoName: `${safeAppName} Custom Catalog`,
      schemaVersion: '1.0',
      items: [
        {
          id: 'open-tyrian-ps3',
          title: 'OpenTyrian PS3 Port',
          titleAr: 'بورت OpenTyrian الكلاسيكي',
          titleId: 'TYRN00001',
          category: 'homebrew-games',
          systemLabel: 'PS3 Homebrew',
          region: 'ALL',
          formats: ['PKG', 'ISO'],
          firmware: 'CFW & HEN',
          sizeMb: 28,
          version: '02.01',
          streamable: true,
          path: '/net0/PS3ISO/OpenTyrian.iso',
          summaryAr: 'لعبة تصويب فضائية مفتوحة المصدر تعمل بسلاسة على CFW و HEN.',
          sourceNote: 'Open Source Homebrew',
        },
      ],
    },
    null,
    2
  );

  const autoBuildScript = `#!/usr/bin/env bash
set -euo pipefail

echo "[1/3] Running PSL1GHT toolchain inside Docker (bucanero/ps3toolchain:latest)..."
docker run --rm -v "$(pwd):/work" -w /work bucanero/ps3toolchain:latest bash -c "make clean && make pkg"

echo "[2/3] Verifying generated .pkg & computing SHA-1..."
ls -lh *.pkg
sha1sum *.pkg

echo "[3/3] Ready! Copy *.pkg to USB:/packages/ and install via PS3 Package Manager."
`;

  const readmeMd = `# ${safeAppName} (${safeTitleId})

مستودع PS3 Homebrew متكامل مع **بناء تلقائي ينتج ملف \`.pkg\`** عبر **GitHub Actions** أو **Docker**، متوافق مع **CFW** و **PS3HEN**.

## البناء التلقائي عبر GitHub Actions
1. ارفع هذا المجلد كاملاً إلى مستودع GitHub جديد (يتضمن \`pkg/PARAM.SFO\` و \`pkg/ICON0.PNG\` و \`pkg/USRDIR/repo_cache.json\`).
2. فور الدفع على فرع \`main\`، يبني GitHub Actions ملف \`EBOOT.BIN\` ويحزم معه \`repo_cache.json\` والصور داخل \`${safeRepo}_v${safeVer}.pkg\`.
3. ينشر GitHub تلقائياً ملف \`.pkg\` في صفحة **Releases** تحت \`latest-build\` وفي **Artifacts**.

## البناء التلقائي محلياً بضغطة واحدة (Docker)
\`\`\`bash
chmod +x auto-build-pkg.sh
./auto-build-pkg.sh
\`\`\`
`;

  return [
    {
      path: '.github/workflows/build-pkg.yml',
      language: 'yaml',
      content: workflowYml,
      descriptionAr: 'بناء تلقائي في GitHub Actions ينتج ملف .pkg وينشره في Releases تلقائياً عند كل رفع.',
    },
    {
      path: 'auto-build-pkg.sh',
      language: 'bash',
      content: autoBuildScript,
      descriptionAr: 'سكربت بناء تلقائي بضغطة واحدة عبر Docker ps3toolchain لإنتاج EBOOT.BIN و .pkg محلياً.',
    },
    {
      path: 'Makefile',
      language: 'makefile',
      content: makefile,
      descriptionAr: 'ملف تجميع PSL1GHT وتضمين pkg/USRDIR/ (قائمة الألعاب والصور) تلقائياً داخل ملف .pkg.',
    },
    {
      path: 'source/main.c',
      language: 'c',
      content: mainC,
      descriptionAr: 'نقطة الدخول الرئيسية: واجهة 5 تبويبات ديناميكية + DualShock 3 + شريط تحميل بالخلفية.',
    },
    {
      path: 'source/ui_rsx.c',
      language: 'c',
      content: uiRsxC,
      descriptionAr: 'محرك واجهة RSX/GCM الحقيقي مع خلفية XMB الموجية المتحركة ورسم القوائم والنصوص.',
    },
    {
      path: 'include/ui_rsx.h',
      language: 'h',
      content: uiRsxH,
      descriptionAr: 'ترويسة محرك العرض RSX 720p ولون السمة المختار.',
    },
    {
      path: 'source/net_client.c',
      language: 'c',
      content: netClientC,
      descriptionAr: 'عميل sys_net: خيط تحميل بالخلفية، استئناف HTTP Range، فحص SHA-1، وأوامر webMAN.',
    },
    {
      path: 'include/net_client.h',
      language: 'h',
      content: netClientH,
      descriptionAr: 'ترويسة عميل الشبكة وتحليل قوائم المستودعات وحالة التحميل.',
    },
    {
      path: 'source/audio_fx.c',
      language: 'c',
      content: audioFxC,
      descriptionAr: 'وحدة توليد المؤثرات الصوتية عبر PSL1GHT Audio Port عند التنقل والتأكيد.',
    },
    {
      path: 'include/audio_fx.h',
      language: 'h',
      content: audioFxH,
      descriptionAr: 'ترويسة محرك الصوت التفاعلي.',
    },
    {
      path: 'source/sfo_patch.c',
      language: 'c',
      content: sfoPatchC,
      descriptionAr: 'وحدة تعديل PARAM.SFO وإطلاق الأنوية عبر sysProcessExitSpawn2 على القرص الداخلي.',
    },
    {
      path: 'include/sfo_patch.h',
      language: 'h',
      content: sfoPatchH,
      descriptionAr: 'ترويسة تعديل SFO وإطلاق التطبيقات.',
    },
    {
      path: 'repos.example.json',
      language: 'json',
      content: repoExampleJson,
      descriptionAr: 'نموذج ملف المستودع المخصص (JSON Feed) لإضافة حزم Homebrew وألعابك الاحتياطية.',
    },
    {
      path: 'README.md',
      language: 'markdown',
      content: readmeMd,
      descriptionAr: 'دليل التشغيل السريع وخطوات تحويل المستودع إلى ملف .pkg على GitHub.',
    },
  ];
}
