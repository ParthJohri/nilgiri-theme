// One small wrapper around GNOME Shell's shader effects. GNOME 46 to 50 have
// Shell.GLSLEffect, GNOME 51 replaced it with Clutter.ShaderEffect.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';

const MODERN = !Shell.GLSLEffect;
const FRAGMENT = MODERN || !Shell.SnippetHook
    ? Cogl.SnippetHook.FRAGMENT
    : Shell.SnippetHook.FRAGMENT;

const classes = new Map();

export function readText(path) {
    const [, bytes] = GLib.file_get_contents(path);
    return new TextDecoder().decode(bytes);
}

// A GObject class is registered once per shader and then reused, because the
// compiled program belongs to the class.
function shaderClass(name, declarations, code) {
    if (classes.has(name))
        return classes.get(name);

    const info = {GTypeName: `Nilgiri_${name}`};
    let klass;
    if (MODERN) {
        klass = GObject.registerClass(info, class extends Clutter.ShaderEffect {
            vfunc_get_static_snippet() {
                const snippet = Cogl.Snippet.new(FRAGMENT, declarations, null);
                snippet.set_replace(code);
                return snippet;
            }

            vfunc_paint_target(...args) {
                attachMaps(this);
                super.vfunc_paint_target(...args);
            }

            uniform(key, ...values) {
                this.set_uniform_float(key, values.length, values);
            }
        });
    } else {
        klass = GObject.registerClass(info, class extends Shell.GLSLEffect {
            vfunc_build_pipeline() {
                this.add_glsl_snippet(FRAGMENT, declarations, code, true);
            }

            vfunc_paint_target(...args) {
                attachMaps(this);
                super.vfunc_paint_target(...args);
            }

            uniform(key, ...values) {
                this._places ??= new Map();
                if (!this._places.has(key))
                    this._places.set(key, this.get_uniform_location(key));
                this.set_uniform_float(this._places.get(key), values.length, values);
            }
        });
    }
    classes.set(name, klass);
    return klass;
}

// Extra pictures for a shader: [uniform, texture, [smaller, larger, edge]].
// GNOME makes the pipeline just before it draws the first picture.
function attachMaps(shader) {
    const pipeline = shader.get_pipeline();
    if (!pipeline || pipeline === shader._attached)
        return;
    shader._attached = pipeline;
    shader.maps.forEach(([name, texture, [smaller, larger, edge]], i) => {
        const layer = i + 1;
        pipeline.set_layer_texture(layer, texture);
        pipeline.set_layer_filters(layer, smaller, larger);
        pipeline.set_layer_wrap_mode(layer, edge);
        const place = pipeline.get_uniform_location(name);
        if (place >= 0)
            pipeline.set_uniform_1i(place, layer);
    });
}

// `body` has to define vec4 picture(vec2 uv), with uv from 0 to 1, y pointing
// down and premultiplied alpha in the result.
export function createShader(name, body, maps = []) {
    const klass = shaderClass(name, body,
        'cogl_color_out = picture(cogl_tex_coord_in[0].xy) * cogl_color_in.a;');
    const shader = new klass();
    shader.maps = maps;
    return shader;
}
