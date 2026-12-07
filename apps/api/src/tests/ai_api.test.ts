import { describe, it, expect, vi, beforeEach } from 'vitest';
import { scanSlipHandler } from '../controllers/ai.controller.js';
import * as aiExtractionService from '../services/aiExtractionService.js';
import { verificationService } from '../services/verification.service.js';

vi.mock('../services/aiExtractionService.js', () => ({
  extractFromImage: vi.fn(),
}));

describe('AI API Controller', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockReply = {
      status: vi.fn().mockReturnThis(),
      send: vi.fn().mockReturnThis(),
    };
  });

  describe('scanSlipHandler', () => {
    it('should return 400 if no file is uploaded', async () => {
      mockRequest = {
        parts: async function* () {
          // Yield nothing to simulate no file
        },
      };

      await scanSlipHandler(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(400);
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({
        error: 'No slip image content detected.'
      }));
    });

    it('should extract data and return success with telemetry', async () => {
      const mockFile = {
        type: 'file',
        toBuffer: vi.fn().mockResolvedValue(Buffer.from('fake-image')),
        mimetype: 'image/png',
        filename: 'slip.png'
      };
      mockRequest = {
        parts: async function* () {
          yield mockFile;
        },
        headers: {}
      };

      const mockData = { amount: 100, date: '2026-05-14' };
      const mockTelemetry = { model: 'gemini-1.5-flash', latencyMs: 120, success: true };
      
      (aiExtractionService.extractFromImage as any).mockResolvedValue({
        data: mockData,
        telemetry: mockTelemetry
      });

      await scanSlipHandler(mockRequest, mockReply);

      expect(aiExtractionService.extractFromImage).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith({
        success: true,
        data: mockData,
        telemetry: mockTelemetry
      });
    });
  });

  describe('verificationService.verifySlipPayload (NEX-92)', () => {
    it('returns deterministic receiverName and amount matching payload patterns', async () => {
      const kbank = await verificationService.verifySlipPayload('QR-0461-TEST');
      expect(kbank.success).toBe(true);
      expect(kbank.data.amount).toBe(8500);
      expect(kbank.data.receiverName).toBe('เนรัญชรา (KBank)');
      expect(Number.isNaN(new Date(kbank.data.transTime).getTime())).toBe(false);

      const scb = await verificationService.verifySlipPayload('QR-6121-TEST');
      expect(scb.data.amount).toBe(10000);
      expect(scb.data.receiverName).toBe('เนรัญชรา (SCB/MyMo)');

      const fallback = await verificationService.verifySlipPayload('SHORT-QR');
      expect(fallback.data.amount).toBe(1250);
      expect(fallback.data.receiverName).toBe('NEXWORTH CO., LTD.');
    });
  });
});
