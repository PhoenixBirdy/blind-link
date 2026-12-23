import { ButtonComponent, Modal } from 'obsidian';
import type { App } from 'obsidian';
import { t } from '../i18n';

export class ConfirmModal extends Modal {
	constructor(
		app: App,
		title: string,
		private readonly text: string,
		private readonly okText: string,
		private readonly onConfirm: () => Promise<void>,
	) {
		super(app);
		this.setTitle(title);
	}

	onOpen(): void {
		this.contentEl.createEl('p', { text: this.text });
		const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
		new ButtonComponent(buttons).setButtonText(t('btn.cancel')).onClick(() => this.close());
		new ButtonComponent(buttons)
			.setButtonText(this.okText)
			.setClass('mod-warning')
			.onClick(async () => {
				this.close();
				await this.onConfirm();
			});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
