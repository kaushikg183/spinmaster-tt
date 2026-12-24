// Storage addresses are independent of scoring rules. Only the legacy TT
// dataset can be untagged, and only TT uses the original root documents.
window.SportStore = function SportStore(sport) {
  if (typeof sport !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(sport)) throw Error('Invalid sport');
  const legacy = sport === 'table-tennis';
  function documentPath(collection, id) {
    if (!['users','clubs'].includes(collection) || !id || typeof id !== 'string' || id.includes('/'))
      throw Error('Invalid storage address');
    return legacy ? [collection,id] : [collection,id,'sports',sport];
  }
  function assertSport(data) {
    const check = item => {
      if (item && item.sport !== sport && !(legacy && item.sport === undefined))
        throw Error('Cannot combine records from different sports.');
    };
    check(data);
    for (const key of ['players','matches','bin','tournaments']) {
      if (Array.isArray(data?.[key])) data[key].forEach(check);
    }
  }
  return Object.freeze({
    sport, documentPath, assertSport,
    prefix: legacy ? 'spinmaster_d_' : 'spinmaster_sport_' + sport + '_',
    recoveryPrefix: legacy ? 'sm_recovery_' : 'sm_recovery_sport_' + sport + '_'
  });
};
window.TTStore = SportStore('table-tennis');
