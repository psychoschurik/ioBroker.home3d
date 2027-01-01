import assert from 'node:assert/strict';
import test from 'node:test';
import { entities, validateMappings, weatherCondition } from '../frontend/entities';
import type { StateObject } from '../frontend/model';
import { weatherDevice } from '../frontend/weather-device';

const o = (type: string, role: string, unit?: string): StateObject =>
    ({ type: 'state', common: { type, role, unit, read: true } }) as StateObject;

// the objects of Pirate Weather 0.9.0
const P = 'pirate-weather.0.weather.currently';
const pirate: Record<string, StateObject> = {
    [`${P}.apparentTemperature`]: o('number', 'value.temperature.feelslike', '°C'),
    [`${P}.cloudCover`]: o('number', 'value.clouds', '%'),
    [`${P}.dewPoint`]: o('number', 'value.temperature.dewpoint', '°C'),
    [`${P}.feelsLike`]: o('number', 'value.temperature', '°C'),
    [`${P}.humidity`]: o('number', 'value.humidity', '%'),
    [`${P}.icon`]: o('string', 'weather.icon.name'),
    [`${P}.iconUrl`]: o('string', 'weather.icon'),
    [`${P}.summary`]: o('string', 'weather.title'),
    [`${P}.temperature`]: o('number', 'value.temperature', '°C'),
    [`${P}.visibility`]: o('number', 'value.distance.visibility', 'km'),
    [`${P}.windBearing`]: o('number', 'value.direction.wind', '°'),
    [`${P}.windGust`]: o('number', 'value.speed.wind.gust', 'm/s'),
    [`${P}.windSpeed`]: o('number', 'value.speed.wind', 'm/s'),
    [`${P}.deeper.icon`]: o('string', 'weather.icon.name'),
};

// Bright Sky: the wind and the visibility only by name
const B = 'brightsky.0.current';
const bright: Record<string, StateObject> = {
    [`${B}.cloud_cover`]: o('number', 'value.clouds', '%'),
    [`${B}.condition`]: o('string', 'text'),
    [`${B}.conditionUI`]: o('string', 'weather.state'),
    [`${B}.icon`]: o('string', 'weather.icon.name'),
    [`${B}.icon_special`]: o('string', 'weather.icon.name'),
    [`${B}.relative_humidity`]: o('number', 'value.humidity', '%'),
    [`${B}.temperature`]: o('number', 'value.temperature', '°C'),
    [`${B}.visibility`]: o('number', 'value.distance', 'm'),
    [`${B}.wind_direction_10`]: o('number', 'value', '°'),
    [`${B}.wind_gust_speed_10`]: o('number', 'value', 'km/h'),
    [`${B}.wind_speed_10`]: o('number', 'value', 'km/h'),
};

test('the temperature of Pirate Weather chosen: its weather device with the condition and the values beside it', () => {
    const m = weatherDevice(`${P}.temperature`, pirate, {}, 'Weather')!;
    assert.match(m.entity_id, /^weather\.[a-z0-9_]+$/);
    assert.equal(m.state, `${P}.icon`);
    validateMappings([m], pirate);
    const vals: Record<string, unknown> = {
        icon: 'light-snow',
        temperature: -1.5,
        feelsLike: -6,
        cloudCover: 88,
        humidity: 93,
        dewPoint: -2,
        visibility: -999,
        windSpeed: 4,
        windGust: 9,
        windBearing: 130,
    };
    const states = Object.fromEntries(Object.entries(vals).map(([k, val]) => [`${P}.${k}`, { val, ts: 1 }]));
    const e = entities([m], states as never, pirate)[m.entity_id];
    assert.equal(e.state, 'snowy');
    assert.equal(e.attributes.temperature, -1.5, 'not the felt one of the same role');
    assert.equal(e.attributes.cloud_coverage, 88);
    assert.equal(e.attributes.wind_speed, 4);
    assert.equal(e.attributes.wind_speed_unit, 'm/s');
    assert.equal(e.attributes.wind_gust_speed, 9);
    assert.equal(e.attributes.wind_bearing, 130);
    assert.equal(e.attributes.visibility, null, '-999 is not available, no thick fog');
    assert.equal(e.attributes.visibility_unit, 'km');
});

test('Bright Sky: the symbol, not the translated text; wind and visibility by name', () => {
    const states = { [`${B}.conditionUI`]: { val: 'Schnee' }, [`${B}.condition`]: { val: 'snow' } };
    for (const chosen of ['conditionUI', 'condition', 'icon', 'cloud_cover']) {
        const m = weatherDevice(`${B}.${chosen}`, bright, states as never, 'Weather')!;
        assert.equal(m.state, `${B}.icon`, chosen);
        assert.deepEqual(m.attributes!.wind_speed, { id: `${B}.wind_speed_10`, map: { '-999': null } });
        assert.equal(m.attributes!.wind_speed_unit, 'km/h');
        assert.equal((m.attributes!.wind_gust_speed as { id: string }).id, `${B}.wind_gust_speed_10`);
        assert.equal((m.attributes!.wind_bearing as { id: string }).id, `${B}.wind_direction_10`);
        assert.equal(m.attributes!.visibility_unit, 'm');
    }
});

test('a WMO code, a text of its own, and a channel without weather', () => {
    const wmo = { 'a.0.now.temperature_2m': o('number', 'value.temperature'), 'a.0.now.weather_code': o('number', 'value') };
    assert.equal(weatherDevice('a.0.now.temperature_2m', wmo, {}, 'W')!.convert, 'wmo');
    const own = { '0_userdata.0.w.now': o('string', 'text') };
    assert.equal(
        weatherDevice('0_userdata.0.w.now', own, { '0_userdata.0.w.now': { val: 'rainy' } } as never, 'W')!.state,
        '0_userdata.0.w.now',
    );
    const station = { 's.0.out.temperature': o('number', 'value.temperature'), 's.0.out.name': o('string', 'text') };
    assert.equal(weatherDevice('s.0.out.temperature', station, { 's.0.out.name': { val: 'Garten' } } as never, 'W'), null);
});

test('no condition of a later day or hour, and none of a neighbour that is no weather', () => {
    const accu = {
        'accuweather.0.Summary.Temperature': o('number', 'value.temperature'),
        'accuweather.0.Summary.WeatherText': o('string', 'weather.state'),
        'accuweather.0.Summary.WeatherText_d2': o('string', 'weather.state.forecast.2'),
    };
    const at = (now: string): unknown => ({
        'accuweather.0.Summary.WeatherText': { val: now },
        'accuweather.0.Summary.WeatherText_d2': { val: 'Snow' },
    });
    const pick = (now: string): string | undefined =>
        weatherDevice('accuweather.0.Summary.Temperature', accu, at(now) as never, 'W')?.state;
    assert.equal(pick('Cloudy'), 'accuweather.0.Summary.WeatherText');
    assert.equal(pick('Hot'), undefined);
    const own = { '0_userdata.0.temp': o('number', 'value.temperature'), '0_userdata.0.phase': o('string', 'state') };
    assert.equal(weatherDevice('0_userdata.0.temp', own, { '0_userdata.0.phase': { val: 'night' } } as never, 'W'), null);
});

test('the names of weather symbols', () => {
    for (const [name, condition] of Object.entries({
        'clear-day': 'sunny',
        'clear-night': 'clear-night',
        'mostly-clear-day': 'sunny',
        'partly-cloudy-night': 'partlycloudy',
        'mostly-cloudy-day': 'cloudy',
        cloudy: 'cloudy',
        drizzle: 'rainy',
        'light-rain': 'rainy',
        'heavy-rain': 'pouring',
        'possible-rain-day': 'cloudy',
        'very-light-sleet': 'snowy-rainy',
        flurries: 'snowy',
        thunderstorm: 'lightning-rainy',
        mist: 'fog',
        'dangerous-wind': 'windy',
        'weather-snowy-heavy': 'snowy',
        'weather-night': 'clear-night',
        'snowy-rainy': 'snowy-rainy',
        'https://openweathermap.org/img/wn/10d@2x.png': 'rainy',
        'http://openweathermap.org/img/w/09d.png': 'rainy',
        'Mostly cloudy w/ showers': 'rainy',
        'Light Rain/Wind': 'rainy',
        'T-storms': 'lightning-rainy',
        Fair: 'sunny',
        window_open: 'unknown',
        train: 'unknown',
        'not-available': 'unknown',
        none: 'unknown',
        '/adapter/brightsky/icons/icebear/snow.svg': 'unknown',
        Garten: 'unknown',
    })) {
        assert.equal(weatherCondition(name), condition, name);
    }
});
