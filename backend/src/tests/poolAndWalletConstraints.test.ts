import test from 'node:test';
import assert from 'node:assert/strict';
import { ScholarshipPool } from '../models/scholarshipPool.model';
import { StudentScholarship } from '../models/studentScholarship.model';

function findSchemaIndex(schema: any, key: string[]) {
  return schema.indexes().find(([fields]: [Record<string, unknown>]) => {
    const name = Object.keys(fields);

    return name.length === key.length && key.every((k) => name.includes(k));
  });
}

test('A19 — mot truong duoc mo NHIEU chuong trinh hoc bong', () => {
  const universityField = ScholarshipPool.schema.path('university');

  assert.equal(
    Boolean(universityField?.options?.unique),
    false,
    '`university` KHONG duoc mang unique - neu khong, moi truong chi' + ' duoc mot pool va A19 hong',
  );

  const compound = findSchemaIndex(ScholarshipPool.schema, ['university', 'programName']);

  assert.ok(compound, 'phai co index ghep {university, programName}');

  assert.equal(
    compound[1]?.unique,
    true,
    'index ghep phai unique - neu khong, mot truong tao duoc hai' + ' chuong trinh TRUNG TEN',
  );
});

test('A19 — programName la truong bat buoc, co mac dinh', () => {
  const field = ScholarshipPool.schema.path('programName');

  assert.ok(field, 'phai co truong `programName`');

  assert.equal(field.isRequired, true, '`programName` phai bat buoc');

  assert.ok((field as any).defaultValue, '`programName` phai co gia tri mac dinh de khong pha loi goi cu');
});

test('A21 — mot vi chi dung cho DUNG MOT suat hoc bong, toan cuc', () => {
  const globalIndex = findSchemaIndex(StudentScholarship.schema, ['walletAddress']);

  assert.ok(globalIndex, 'phai co index TOAN CUC tren `walletAddress` - index' + ' {pool, walletAddress} la KHONG DU');

  assert.equal(globalIndex[1]?.unique, true, 'index toan cuc phai unique, neu khong thi khong chan duoc gi');
});

test('A21 — chan VINH VIEN, khong phu thuoc trang thai pool', () => {
  const globalIndex = findSchemaIndex(StudentScholarship.schema, ['walletAddress']);

  assert.equal(
    globalIndex[1]?.partialFilterExpression,
    undefined,
    'index toan cuc khong duoc loc theo trang thai - su kien cu tren' + ' chuoi khong bien mat khi pool dong',
  );
});
