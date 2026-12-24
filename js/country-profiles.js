/* Nominal grid profiles for form guidance. Verify project/utility exceptions separately. */
const FspCountries = (() => {
  const names = `Afghanistan|Albania|Algeria|Andorra|Angola|Argentina|Armenia|Australia|Austria|Azerbaijan|Bahrain|Bangladesh|Belarus|Belgium|Bolivia|Bosnia and Herzegovina|Botswana|Brazil|Brunei|Bulgaria|Cambodia|Cameroon|Canada|Chile|China|Colombia|Costa Rica|Croatia|Cuba|Cyprus|Czech Republic|Denmark|Dominican Republic|Ecuador|Egypt|El Salvador|Estonia|Ethiopia|Finland|France|Georgia|Germany|Ghana|Greece|Guatemala|Honduras|Hong Kong|Hungary|Iceland|India|Indonesia|Iran|Iraq|Ireland|Israel|Italy|Jamaica|Japan|Jordan|Kazakhstan|Kenya|South Korea|Kuwait|Kyrgyzstan|Laos|Latvia|Lebanon|Libya|Lithuania|Luxembourg|Malaysia|Maldives|Malta|Mexico|Mongolia|Morocco|Myanmar|Nepal|Netherlands|New Zealand|Nicaragua|Nigeria|North Macedonia|Norway|Oman|Pakistan|Panama|Paraguay|Peru|Philippines|Poland|Portugal|Qatar|Romania|Russia|Saudi Arabia|Serbia|Singapore|Slovakia|Slovenia|South Africa|Spain|Sri Lanka|Sweden|Switzerland|Taiwan|Tanzania|Thailand|Tunisia|Turkey|Ukraine|United Arab Emirates|United Kingdom|United States|Uruguay|Uzbekistan|Venezuela|Vietnam|Zambia|Zimbabwe`.split('|');
  const hz50 = `Afghanistan|Albania|Algeria|Andorra|Angola|Argentina|Armenia|Australia|Austria|Azerbaijan|Bahrain|Bangladesh|Belarus|Belgium|Bosnia and Herzegovina|Botswana|Brunei|Bulgaria|Cambodia|Cameroon|China|Croatia|Cyprus|Czech Republic|Denmark|Egypt|Estonia|Ethiopia|Finland|France|Georgia|Germany|Ghana|Greece|Hong Kong|Hungary|Iceland|India|Indonesia|Iran|Iraq|Ireland|Israel|Italy|Jordan|Kazakhstan|Kenya|Kuwait|Kyrgyzstan|Laos|Latvia|Lebanon|Libya|Lithuania|Luxembourg|Malaysia|Maldives|Malta|Mongolia|Morocco|Myanmar|Nepal|Netherlands|New Zealand|Nigeria|North Macedonia|Norway|Oman|Pakistan|Paraguay|Poland|Portugal|Qatar|Romania|Russia|Serbia|Singapore|Slovakia|Slovenia|South Africa|Spain|Sri Lanka|Sweden|Switzerland|Tanzania|Thailand|Tunisia|Turkey|Ukraine|United Arab Emirates|United Kingdom|Uruguay|Uzbekistan|Vietnam|Zambia|Zimbabwe`.split('|');
  const hz60 = `Brazil|Canada|Chile|Colombia|Costa Rica|Cuba|Dominican Republic|Ecuador|El Salvador|Guatemala|Honduras|Jamaica|Mexico|Nicaragua|Panama|Peru|Philippines|South Korea|Taiwan|United States|Venezuela`.split('|');
  const additional = `Bahamas|Barbados|Belize|Benin|Bhutan|Burkina Faso|Burundi|Cape Verde|Central African Republic|Chad|Comoros|Democratic Republic of the Congo|Republic of the Congo|Djibouti|Equatorial Guinea|Eritrea|Eswatini|Fiji|Gabon|Gambia|Grenada|Guinea|Guinea-Bissau|Guyana|Haiti|Ivory Coast|Kiribati|Lesotho|Liberia|Madagascar|Malawi|Mali|Marshall Islands|Mauritania|Mauritius|Micronesia|Moldova|Monaco|Montenegro|Mozambique|Namibia|Nauru|Niger|Palau|Papua New Guinea|Rwanda|Saint Kitts and Nevis|Saint Lucia|Saint Vincent and the Grenadines|Samoa|San Marino|Sao Tome and Principe|Senegal|Seychelles|Sierra Leone|Solomon Islands|Somalia|South Sudan|Sudan|Suriname|Syria|Tajikistan|Timor-Leste|Togo|Tonga|Trinidad and Tobago|Turkmenistan|Tuvalu|Uganda|Vanuatu|Vatican City|Yemen`.split('|');
  const fixed = Object.fromEntries([...hz50.map(x => [x, 50]), ...hz60.map(x => [x, 60])]);
  const japanLocations = [
    { value: 'hokkaido', label: 'Hokkaido', hz: 50, side: 'Eastern' },
    { value: 'tohoku', label: 'Tohoku', hz: 50, side: 'Eastern' },
    { value: 'kanto', label: 'Kanto', hz: 50, side: 'Eastern' },
    { value: 'tokyo', label: 'Tokyo', hz: 50, side: 'Eastern' },
    { value: 'yokohama', label: 'Yokohama', hz: 50, side: 'Eastern' },
    { value: 'eastern-chubu', label: 'Eastern Chubu', hz: 50, side: 'Eastern' },
    { value: 'western-chubu', label: 'Western / most of Chubu', hz: 60, side: 'Western' },
    { value: 'kansai', label: 'Kansai', hz: 60, side: 'Western' },
    { value: 'osaka', label: 'Osaka', hz: 60, side: 'Western' },
    { value: 'kyoto', label: 'Kyoto', hz: 60, side: 'Western' },
    { value: 'chugoku', label: 'Chugoku', hz: 60, side: 'Western' },
    { value: 'shikoku', label: 'Shikoku', hz: 60, side: 'Western' },
    { value: 'kyushu', label: 'Kyushu', hz: 60, side: 'Western' },
  ];
  const japanFrequency = Object.fromEntries(japanLocations.map(x => [x.value, x]));
  japanFrequency.east = { hz: 50, side: 'Eastern' }; // existing saved records
  japanFrequency.west = { hz: 60, side: 'Western' };
  return { names: names.concat(additional).sort((a, b) => a.localeCompare(b)), fixed, japanLocations, japanFrequency };
})();
