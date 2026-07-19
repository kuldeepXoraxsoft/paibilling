export const pickComparableFields = (row = {}) => ({
  destination: row.destination,
  areaName: row.areaName,
  areaPrefix: row.areaPrefix,
  rate: Number(row.rate),
  initialIncrement: Number(row.initialIncrement),
  subsequentIncrement: Number(row.subsequentIncrement),
});