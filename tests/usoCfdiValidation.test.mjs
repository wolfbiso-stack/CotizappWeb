import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    USOS_CFDI,
    REGIMENES_FISCALES,
    USOS_CFDI_LIST
} from '../src/utils/cfdi/catalogs.js';
import {
    getAvailableUsosCfdi,
    validateUsoCfdiCompatibility,
    getConceptoSuggestions,
    evaluateUsoCfdiWarning,
    PREVENTIVE_WARNING_MESSAGE
} from '../src/utils/cfdi/usoCfdiValidator.js';

test('1. Régimen 601 (Persona Moral): solo muestra usos permitidos por SAT y prioriza habituales CUBI', () => {
    const res = getAvailableUsosCfdi({
        regimenFiscal: '601',
        tipoPersona: 'moral',
        tipoComprobante: 'I'
    });
    const codes = res.all.map((u) => u.code);

    // Permitidos para 601 en ingreso: G01-G03, I01-I08, S01
    assert.ok(codes.includes('G03'));
    assert.ok(codes.includes('G01'));
    assert.ok(codes.includes('I04'));
    assert.ok(codes.includes('I08'));
    assert.ok(codes.includes('G02'));
    assert.ok(codes.includes('S01'));
    assert.ok(codes.includes('I02'));

    // Prohibidos para 601 en ingreso: D01-D10, CP01, CN01
    assert.ok(!codes.includes('D01'));
    assert.ok(!codes.includes('D03'));
    assert.ok(!codes.includes('CP01'));
    assert.ok(!codes.includes('CN01'));

    // Usos habituales aparecen primero
    const habitualesCodes = res.habituales.map((u) => u.code);
    assert.deepEqual(habitualesCodes, ['G03', 'G01', 'I04', 'I08', 'G02', 'S01']);
    assert.deepEqual(codes.slice(0, habitualesCodes.length), habitualesCodes);
});

test('2. Regímenes distintos reciben exactamente sus opciones compatibles SAT', () => {
    // 605 Sueldos y Salarios (PF): solo D01-D10 y S01 en ingreso (no G01-G03 ni I01-I08)
    const r605 = getAvailableUsosCfdi({ regimenFiscal: '605', tipoPersona: 'fisica', tipoComprobante: 'I' });
    const c605 = r605.all.map((u) => u.code);
    assert.ok(c605.includes('S01'));
    assert.ok(c605.includes('D01'));
    assert.ok(c605.includes('D03'));
    assert.ok(!c605.includes('G03'));
    assert.ok(!c605.includes('G01'));
    assert.ok(!c605.includes('I04'));
    assert.ok(!c605.includes('CP01'));
    assert.ok(!c605.includes('CN01'));

    // 616 Sin obligaciones fiscales: únicamente S01 en ingreso
    const r616 = getAvailableUsosCfdi({ regimenFiscal: '616', tipoPersona: 'fisica', tipoComprobante: 'I' });
    assert.deepEqual(r616.all.map((u) => u.code), ['S01']);

    // 626 RESICO PF: G01-G03, I01-I08 y S01 (sin deducciones personales D01-D10)
    const r626 = getAvailableUsosCfdi({ regimenFiscal: '626', tipoPersona: 'fisica', tipoComprobante: 'I' });
    const c626 = r626.all.map((u) => u.code);
    assert.ok(c626.includes('G03'));
    assert.ok(c626.includes('I04'));
    assert.ok(c626.includes('S01'));
    assert.ok(!c626.includes('D01'));
    assert.ok(!c626.includes('D03'));

    // 612 PF Actividad Empresarial: G01-G03, I01-I08, D01-D10 y S01
    const r612 = getAvailableUsosCfdi({ regimenFiscal: '612', tipoPersona: 'fisica', tipoComprobante: 'I' });
    const c612 = r612.all.map((u) => u.code);
    assert.ok(c612.includes('G03'));
    assert.ok(c612.includes('I04'));
    assert.ok(c612.includes('D03'));
    assert.ok(c612.includes('S01'));
    assert.ok(!c612.includes('CP01'));
});

test('3. CP01 no aparece en facturas de ingreso (I), pero se conserva en catálogo y aplica para tipo Pago (P)', () => {
    const ingreso = getAvailableUsosCfdi({ regimenFiscal: '601', tipoPersona: 'moral', tipoComprobante: 'I' });
    assert.ok(!ingreso.all.some((u) => u.code === 'CP01'));

    const pago = getAvailableUsosCfdi({ regimenFiscal: '601', tipoPersona: 'moral', tipoComprobante: 'P' });
    assert.deepEqual(pago.all.map((u) => u.code), ['CP01']);

    // Catálogo oficial completo se conserva intacto para consultas y solicitudes anteriores
    assert.equal(USOS_CFDI.CP01, 'Pagos');
    assert.equal(USOS_CFDI.CN01, 'Nómina');
    assert.equal(USOS_CFDI.D03, 'Gastos funerales');
    assert.equal(USOS_CFDI_LIST.length, 24);
    assert.equal(Object.keys(REGIMENES_FISCALES).length, 19);
});

test('4. Venta de cámaras no genera restricción fiscal artificial ni advertencia con claves comerciales válidas', () => {
    const sug = getConceptoSuggestions({
        conceptos: ['Venta de cámaras de videovigilancia Hikvision 4MP'],
        regimenFiscal: '601',
        tipoPersona: 'moral'
    });
    assert.equal(sug.matched, true);
    assert.deepEqual(sug.suggestedUsos.map((u) => u.code), ['G01', 'G03']);

    // G01, G03 e I08 siguen siendo válidos y sin advertencias restrictivas
    for (const uso of ['G01', 'G03', 'I08', 'S01']) {
        const compat = validateUsoCfdiCompatibility({
            usoCfdi: uso,
            regimenFiscal: '601',
            tipoPersona: 'moral',
            tipoComprobante: 'I'
        });
        assert.equal(compat.valid, true);

        const warn = evaluateUsoCfdiWarning({
            usoCfdi: uso,
            conceptos: ['Venta de cámaras de videovigilancia'],
            regimenFiscal: '601',
            tipoPersona: 'moral'
        });
        assert.equal(warn.hasWarning, false);
    }
});

test('5. D03 para control de alarma genera advertencia preventiva, NO rechazo fiscal automático (cuando el régimen lo permite)', () => {
    const compat = validateUsoCfdiCompatibility({
        usoCfdi: 'D03',
        regimenFiscal: '612',
        tipoPersona: 'fisica',
        tipoComprobante: 'I'
    });
    assert.equal(compat.valid, true);

    const warn = evaluateUsoCfdiWarning({
        usoCfdi: 'D03',
        conceptos: ['Control para alarma'],
        regimenFiscal: '612',
        tipoPersona: 'fisica'
    });
    assert.equal(warn.hasWarning, true);
    assert.equal(warn.message, PREVENTIVE_WARNING_MESSAGE);
    assert.ok(warn.suggestedUsos.some((u) => u.code === 'G01' || u.code === 'G03'));
});

test('6. Combinaciones realmente incompatibles según SAT se bloquean antes de enviar', () => {
    // G03 con 605 (Sueldos y Salarios) -> bloqueado
    assert.equal(
        validateUsoCfdiCompatibility({ usoCfdi: 'G03', regimenFiscal: '605', tipoPersona: 'fisica', tipoComprobante: 'I' }).valid,
        false
    );
    // D03 con 601 (Persona Moral) -> bloqueado
    assert.equal(
        validateUsoCfdiCompatibility({ usoCfdi: 'D03', regimenFiscal: '601', tipoPersona: 'moral', tipoComprobante: 'I' }).valid,
        false
    );
    // D03 con 626 (RESICO PF) -> bloqueado
    assert.equal(
        validateUsoCfdiCompatibility({ usoCfdi: 'D03', regimenFiscal: '626', tipoPersona: 'fisica', tipoComprobante: 'I' }).valid,
        false
    );
    // CP01 en factura de ingreso -> bloqueado
    assert.equal(
        validateUsoCfdiCompatibility({ usoCfdi: 'CP01', regimenFiscal: '601', tipoPersona: 'moral', tipoComprobante: 'I' }).valid,
        false
    );
    // G01 con 616 (Sin obligaciones fiscales) -> bloqueado
    assert.equal(
        validateUsoCfdiCompatibility({ usoCfdi: 'G01', regimenFiscal: '616', tipoPersona: 'fisica', tipoComprobante: 'I' }).valid,
        false
    );
});

test('7. Sugerencias orientativas por conceptos habituales de CUBI Servicios respetan el régimen fiscal', () => {
    const pc = getConceptoSuggestions({ conceptos: ['Venta de computadora portátil'], regimenFiscal: '601' });
    assert.deepEqual(pc.suggestedUsos.map((u) => u.code), ['I04', 'G01']);

    const alarma = getConceptoSuggestions({ conceptos: ['Venta de control de acceso y alarma'], regimenFiscal: '612' });
    assert.deepEqual(alarma.suggestedUsos.map((u) => u.code), ['G01', 'G03']);

    const cctv = getConceptoSuggestions({ conceptos: ['Instalación de CCTV en bodega'], regimenFiscal: '601' });
    assert.deepEqual(cctv.suggestedUsos.map((u) => u.code), ['G03']);

    const rep = getConceptoSuggestions({ conceptos: ['Reparación de impresora Epson'], regimenFiscal: '626' });
    assert.deepEqual(rep.suggestedUsos.map((u) => u.code), ['G03']);

    // Si el régimen es 616 (solo S01), no sugiere G03/I04 incompatibles
    const r616 = getConceptoSuggestions({ conceptos: ['Venta de computadora'], regimenFiscal: '616' });
    assert.equal(r616.matched, false);
    assert.deepEqual(r616.suggestedUsos, []);
});

test('8. Catálogo SAT JSON está sincronizado entre frontend y Edge Function', () => {
    const frontendJson = fs.readFileSync('src/utils/cfdi/satUsoCfdiCatalog.json', 'utf8');
    const backendJson = fs.readFileSync('supabase/functions/_shared/satUsoCfdiCatalog.json', 'utf8');
    assert.deepEqual(JSON.parse(frontendJson), JSON.parse(backendJson));
});
