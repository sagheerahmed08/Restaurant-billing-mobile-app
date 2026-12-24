export const isOtherCategoryName = (name) =>
  String(name || '').trim().toLowerCase() === 'other';

export const compareCategoryNames = (a, b) => {
  const nameA = String(a || '').trim();
  const nameB = String(b || '').trim();
  const aIsOther = isOtherCategoryName(nameA);
  const bIsOther = isOtherCategoryName(nameB);
  if (aIsOther !== bIsOther) return aIsOther ? 1 : -1;
  return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
};

export const sortMenuCategories = (categories = []) =>
  [...categories].sort((a, b) => compareCategoryNames(a?.name, b?.name));
