import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

const resources = {
  en: {
    translation: {
      "app_title": "Freight Modeler",
      "tabs": {
        "dashboard": "Template Library",
        "workflows": "BPMN Process",
        "decisions": "DMN Decisions",
        "forms": "Form Builder",
        "insights": "Insights",
        "tracking": "Live Tracking",
        "simulation": "Simulation"
      },
      "dashboard": {
        "title": "Template Library",
        "subtitle": "Accelerate your design with industry-standard logistics processes.",
        "filters": {
          "all": "All Templates",
          "bpmn": "BPMN Processes",
          "dmn": "DMN Decisions",
          "form": "Form Builders"
        },
        "template_desc": "Pre-configured {{type}} model for {{name}}, ready for customization and deployment.",
        "use_template": "Use Template"
      },
      "footer": {
        "eco_on": "Low Power Mode",
        "eco_off": "Performance Mode",
        "connected": "Connected",
        "syncing": "Syncing...",
        "language": "Language"
      },
      "history": {
        "title": "Version History",
        "no_versions": "No versions saved yet.",
        "current": "Current"
      }
    }
  },
  es: {
    translation: {
      "app_title": "Modelador de Carga",
      "tabs": {
        "dashboard": "Plantillas",
        "workflows": "Procesos BPMN",
        "decisions": "Decisiones DMN",
        "forms": "Formularios",
        "insights": "Análisis",
        "tracking": "Rastreo en Vivo",
        "simulation": "Simulación"
      },
      "dashboard": {
        "title": "Biblioteca de Plantillas",
        "subtitle": "Acelere su diseño con procesos logísticos estándar de la industria.",
        "filters": {
          "all": "Todas las Plantillas",
          "bpmn": "Procesos BPMN",
          "dmn": "Decisiones DMN",
          "form": "Formularios"
        },
        "template_desc": "Modelo {{type}} preconfigurado para {{name}}, listo para personalización y despliegue.",
        "use_template": "Usar Plantilla"
      },
      "footer": {
        "eco_on": "Modo de Bajo Consumo",
        "eco_off": "Modo de Rendimiento",
        "connected": "Conectado",
        "syncing": "Sincronizando...",
        "language": "Idioma"
      },
      "history": {
        "title": "Historial de Versiones",
        "no_versions": "No hay versiones guardadas.",
        "current": "Actual"
      }
    }
  },
  de: {
    translation: {
      "app_title": "Frachtmodellierer",
      "tabs": {
        "dashboard": "Vorlagen",
        "workflows": "BPMN-Prozess",
        "decisions": "DMN-Entscheidungen",
        "forms": "Formular-Ersteller",
        "insights": "Einblicke",
        "tracking": "Live-Verfolgung",
        "simulation": "Simulation"
      },
      "dashboard": {
        "title": "Vorlagenbibliothek",
        "subtitle": "Beschleunigen Sie Ihr Design mit branchenüblichen Logistikprozessen.",
        "filters": {
          "all": "Alle Vorlagen",
          "bpmn": "BPMN-Prozesse",
          "dmn": "DMN-Entscheidungen",
          "form": "Formular-Ersteller"
        },
        "template_desc": "Vorkonfiguriertes {{type}}-Modell für {{name}}, bereit zur Anpassung und Bereitstellung.",
        "use_template": "Vorlage verwenden"
      },
      "footer": {
        "eco_on": "Energiesparmodus",
        "eco_off": "Leistungsmodus",
        "connected": "Verbunden",
        "syncing": "Synchronisieren...",
        "language": "Sprache"
      },
      "history": {
        "title": "Versionsverlauf",
        "no_versions": "Noch keine Versionen gespeichert.",
        "current": "Aktuell"
      }
    }
  }
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false 
    }
  });

export default i18n;
