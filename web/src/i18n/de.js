// Loaded as a single chunk on demand, so a failed request cannot leave a
// partially translated document. Catalogs remain reviewable by subject.
const catalogs = import.meta.glob('./de/*.json', { eager: true, import: 'default' });
export default Object.assign(Object.create(null), ...Object.values(catalogs));
