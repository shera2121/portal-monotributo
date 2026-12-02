import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VERSION_PRIVACIDAD_VIGENTE,
  VERSION_TERMINOS_VIGENTE,
  evaluarEstadoConsentimientoRegistro,
  extraerPdfUrlEvidencia,
  normalizarConsentimientoBackend
} from '../src/utils/consentimiento.js';

test('Versión vigente debe ser 2.1 para Términos y Privacidad', () => {
  assert.equal(VERSION_TERMINOS_VIGENTE, '2.1');
  assert.equal(VERSION_PRIVACIDAD_VIGENTE, '2.1');
});

test('Bloquea cuando falta registro de consentimiento (null o undefined)', () => {
  const resNull = evaluarEstadoConsentimientoRegistro(null);
  assert.equal(resNull.requerido, true);
  assert.equal(resNull.aceptado, false);
  assert.equal(resNull.estado, 'PENDIENTE');
  assert.equal(resNull.versionVigente, '2.1');
  assert.equal(resNull.versionAceptada, null);

  const resUndef = evaluarEstadoConsentimientoRegistro(undefined);
  assert.equal(resUndef.requerido, true);
  assert.equal(resUndef.aceptado, false);
});

test('Bloquea cuando el cliente aceptó una versión anterior (v2.0 vs v2.1)', () => {
  const registroV20 = {
    fechaRegistro: '15/10/2026 10:30:00',
    verTerminos: '2.0',
    verPrivacidad: '2.0',
    estado: 'ACEPTADO',
    fechaRevocacion: '',
    evidencia: 'SHA256:abc123 | https://drive.google.com/file/d/old123/view'
  };

  const res = evaluarEstadoConsentimientoRegistro(registroV20);
  assert.equal(res.requerido, true);
  assert.equal(res.aceptado, false);
  assert.equal(res.estado, 'DESACTUALIZADO');
  assert.equal(res.versionVigente, '2.1');
  assert.equal(res.versionAceptada, '2.0');
  assert.equal(res.pdfUrl, null);
});

test('Bloquea si solo una de las dos versiones coincide con 2.1', () => {
  const registroMixto = {
    fechaRegistro: '01/12/2026 09:00:00',
    verTerminos: '2.1',
    verPrivacidad: '2.0',
    estado: 'ACEPTADO',
    evidencia: ''
  };

  const res = evaluarEstadoConsentimientoRegistro(registroMixto);
  assert.equal(res.requerido, true);
  assert.equal(res.aceptado, false);
});

test('Desbloquea cuando el último registro es ACEPTADO con v2.1 en Términos y Privacidad', () => {
  const urlEsperada = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing';
  const registroV21 = {
    fechaRegistro: '02/12/2026 02:15:00',
    verTerminos: '2.1',
    verPrivacidad: '2.1',
    estado: 'ACEPTADO',
    fechaRevocacion: '',
    evidencia: `SHA256:deadbeef | canal:App Android | ua:Mozilla/5.0 | ${urlEsperada}`
  };

  const res = evaluarEstadoConsentimientoRegistro(registroV21);
  assert.equal(res.requerido, false);
  assert.equal(res.aceptado, true);
  assert.equal(res.estado, 'ACEPTADO');
  assert.equal(res.versionVigente, '2.1');
  assert.equal(res.versionAceptada, '2.1');
  assert.equal(res.fechaAceptacion, '02/12/2026 02:15:00');
  assert.equal(res.pdfUrl, urlEsperada);
});

test('Bloquea inmediatamente cuando el último estado es REVOCADO (incluso v2.1)', () => {
  const registroRevocado = {
    fechaRegistro: '02/12/2026 03:00:00',
    verTerminos: '2.1',
    verPrivacidad: '2.1',
    estado: 'REVOCADO',
    fechaRevocacion: '02/12/2026 03:00:00',
    evidencia: 'REVOCACION | canal:Portal PWA'
  };

  const res = evaluarEstadoConsentimientoRegistro(registroRevocado);
  assert.equal(res.requerido, true);
  assert.equal(res.aceptado, false);
  assert.equal(res.estado, 'REVOCADO');
  assert.equal(res.versionAceptada, null);
  assert.equal(res.fechaRevocacion, '02/12/2026 03:00:00');
  assert.equal(res.pdfUrl, null);
});

test('normalizarConsentimientoBackend aplica criterio fail-closed', () => {
  const sinObjeto = normalizarConsentimientoBackend(null);
  assert.equal(sinObjeto.requerido, true);
  assert.equal(sinObjeto.aceptado, false);

  const v20Backend = normalizarConsentimientoBackend({
    requerido: false,
    aceptado: true,
    versionVigente: '2.1',
    versionAceptada: '2.0',
    fechaAceptacion: '01/11/2026 10:00:00',
    pdfUrl: 'https://drive.google.com/file/d/old/view'
  });
  assert.equal(v20Backend.requerido, true);
  assert.equal(v20Backend.aceptado, false);
  assert.equal(v20Backend.estado, 'DESACTUALIZADO');

  const v21Ok = normalizarConsentimientoBackend({
    requerido: false,
    aceptado: true,
    estado: 'ACEPTADO',
    versionVigente: '2.1',
    versionAceptada: '2.1',
    fechaAceptacion: '02/12/2026 02:20:00',
    pdfUrl: 'https://drive.google.com/file/d/ok21/view'
  });
  assert.equal(v21Ok.requerido, false);
  assert.equal(v21Ok.aceptado, true);
  assert.equal(v21Ok.pdfUrl, 'https://drive.google.com/file/d/ok21/view');
});

test('extraerPdfUrlEvidencia extrae URL limpia de Drive desde Evidencia Técnica', () => {
  const url = extraerPdfUrlEvidencia(
    'SHA256:9999 | canal:App Android | ua:Chrome | https://drive.google.com/file/d/abc123XYZ/view?usp=sharing.'
  );
  assert.equal(url, 'https://drive.google.com/file/d/abc123XYZ/view?usp=sharing');
  assert.equal(extraerPdfUrlEvidencia('SHA256:9999 | sin url'), null);
});
