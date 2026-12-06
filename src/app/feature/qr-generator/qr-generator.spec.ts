import { QrGenerator } from './qr-generator';
import { convertToParamMap } from '@angular/router';
import { Subject, of } from 'rxjs';

import type { Location } from '@angular/common';
import type { ChangeDetectorRef } from '@angular/core';
import type { ActivatedRoute, Router } from '@angular/router';
import type { AddressService } from '../../core/services/address.service';
import type { AgentService } from '../../core/services/agent.service';
import type { AgentFollowService } from '../../core/services/agent-follow.service';
import type { AuthService } from '../../core/services/auth.service';
import type { QrCodeService } from '../../core/services/qr-code.service';
import type { UserService } from '../../core/services/user.service';

function createComponent(): QrGenerator {
  return new QrGenerator(
    null as unknown as Location,
    null as unknown as Router,
    null as unknown as QrCodeService,
    null as unknown as AgentService,
    null as unknown as AuthService,
    null as unknown as UserService,
    null as unknown as AddressService,
    null as unknown as ChangeDetectorRef,
    null as unknown as ActivatedRoute,
    null as unknown as AgentFollowService,
  );
}

describe('QrGenerator agent booked from a profile', () => {
  const lockedAgent = { uuid: 'agent-a', firstname: 'Asha', lastname: 'Ali', availability_status: 'available', transport_methods: ['sea'] };
  const otherAgent = { uuid: 'agent-b', firstname: 'Other', lastname: 'Agent', availability_status: 'available', transport_methods: ['sea'] };

  function setup(queryParams: Record<string, string>) {
    const agentAddresses: Record<string, Subject<{ data: unknown[] }>> = {};
    const agentService = {
      getPublicAgentProfile: vi.fn(() => of(lockedAgent)),
      getAvailableAgents: vi.fn(),
    };
    const followService = {
      list: vi.fn(() => of({ data: { agents: [lockedAgent, otherAgent], pagination: { current_page: 1, has_more: false, total: 2 } } })),
    };
    const addressService = {
      getAddresses: vi.fn(),
      getAddressesByUserUuid: vi.fn((uuid: string) => (agentAddresses[uuid] ??= new Subject())),
    };
    const route = { snapshot: { queryParamMap: convertToParamMap(queryParams) } };
    const authService = { getUser: vi.fn(() => ({ uuid: 'customer-1', role: 'Buyer' })), isAuthenticated: vi.fn(() => true) };
    const component = new QrGenerator(
      null as unknown as Location, null as unknown as Router, null as unknown as QrCodeService,
      agentService as unknown as AgentService, authService as unknown as AuthService, null as unknown as UserService,
      addressService as unknown as AddressService, { detectChanges: vi.fn() } as unknown as ChangeDetectorRef,
      route as unknown as ActivatedRoute, followService as unknown as AgentFollowService,
    );
    component.ngOnInit();
    return { component, agentService, followService, addressService, agentAddresses };
  }

  it('offers only followed agents and never requests the marketplace agent list', () => {
    const { component, agentService, followService } = setup({});
    expect(followService.list).toHaveBeenCalledWith(1, 100);
    expect(agentService.getAvailableAgents).not.toHaveBeenCalled();
    component.selectedTransportMethod = 'sea';
    expect(component.filteredAgents.map(agent => agent.uuid)).toEqual(['agent-a', 'agent-b']);
  });

  it('fixes the agent from the Book button and never loads other agents', () => {
    const { component, agentService, followService } = setup({ agent: 'agent-a' });
    expect(agentService.getAvailableAgents).not.toHaveBeenCalled();
    expect(followService.list).not.toHaveBeenCalled();
    expect(component.selectedAgent?.uuid).toBe('agent-a');
    expect(component.selectedTransportMethod).toBe('sea');
    component.clearAgent();
    component.selectAgent(otherAgent);
    expect(component.selectedAgent?.uuid).toBe('agent-a');
    expect(component.agents.map(agent => agent.uuid)).toEqual(['agent-a']);
  });

  it('keeps the fixed agent when starting another parcel', () => {
    const { component } = setup({ agent: 'agent-a' });
    component.resetForm();
    expect(component.selectedAgent?.uuid).toBe('agent-a');
  });

  it('loads only the selected agent addresses and ignores a late reply for a previous agent', () => {
    const { component, addressService, agentAddresses } = setup({});
    expect(addressService.getAddresses).not.toHaveBeenCalled();
    component.selectedTransportMethod = 'sea';
    component.selectAgent(lockedAgent);
    component.selectAgent(otherAgent);
    agentAddresses['agent-b'].next({ data: [{ id: 2, address_line: 'B warehouse', address_type: 'abroad', transport_method: 'sea' }] });
    agentAddresses['agent-a'].next({ data: [{ id: 1, address_line: 'A warehouse', address_type: 'abroad', transport_method: 'sea' }] });
    expect(component.addresses.map(address => address.id)).toEqual([2]);
    expect(component.selectedAddress?.id).toBe(2);
    expect(component.isLoadingAddresses).toBe(false);
  });

  it('asks only for abroad addresses and never offers a local (Tanzania) address', () => {
    const { component, addressService, agentAddresses } = setup({});
    component.selectedTransportMethod = 'sea';
    component.selectAgent(lockedAgent);
    expect(addressService.getAddressesByUserUuid).toHaveBeenCalledWith('agent-a', 'abroad');
    agentAddresses['agent-a'].next({ data: [
      { id: 1, address_line: 'Kariakoo store', address_type: 'local', transport_method: 'sea' },
      { id: 3, address_line: 'Yiwu market', address_type: 'abroad', transport_method: 'sea', country: { id: 9, name: 'China', iso2: 'CN' } },
    ] });
    expect(component.filteredAddresses.map(address => address.id)).toEqual([3]);
    expect(component.selectedAddress?.id).toBe(3);
  });
});

describe('QrGenerator photo removal', () => {
  it('clears pending removals when starting a new product', () => {
    const component = createComponent();
    component.removedExistingPhotos = ['https://pub-example.r2.dev/qr-code-photos/old.jpg'];
    component.resetForm();
    expect(component.removedExistingPhotos).toEqual([]);
  });

  it('queues existing photos once and ignores local previews when clearing all', () => {
    const component = createComponent();
    const existingUrl = 'https://pub-example.r2.dev/products/existing.jpg';
    component.productPhotos = [
      { file: new File([], 'existing'), preview: existingUrl, isExisting: true },
      { file: new File([], 'duplicate'), preview: existingUrl, isExisting: true },
      { file: new File(['new'], 'new'), preview: 'data:image/png;base64,new' },
      { file: new File(['local'], 'local'), preview: 'blob:http://localhost/photo' },
    ];

    component.clearAllPhotos();
    component.clearAllPhotos();

    expect(component.productPhotos).toEqual([]);
    expect(component.removedExistingPhotos).toEqual([existingUrl]);
  });
});

describe('QrGenerator for signed-out visitors', () => {
  it('explains that QR codes need an account instead of loading anything', () => {
    const followService = { list: vi.fn() };
    const authService = { getUser: vi.fn(() => null), isAuthenticated: vi.fn(() => false), rememberReturnUrl: vi.fn() };
    const router = { url: '/qr-generator', navigate: vi.fn() };
    const component = new QrGenerator(
      null as unknown as Location, router as unknown as Router, null as unknown as QrCodeService,
      null as unknown as AgentService, authService as unknown as AuthService, null as unknown as UserService,
      null as unknown as AddressService, { detectChanges: vi.fn() } as unknown as ChangeDetectorRef,
      { snapshot: { queryParamMap: convertToParamMap({}) } } as unknown as ActivatedRoute,
      followService as unknown as AgentFollowService,
    );
    component.ngOnInit();
    expect(component.showLoginPrompt).toBe(true);
    expect(followService.list).not.toHaveBeenCalled();

    component.signInFromPrompt();
    expect(router.navigate).toHaveBeenCalledWith(['/sign-in'], { queryParams: { returnUrl: '/qr-generator' } });
    component.signUpFromPrompt();
    expect(authService.rememberReturnUrl).toHaveBeenCalledWith('/qr-generator');
    expect(router.navigate).toHaveBeenCalledWith(['/sign-up']);
  });
});

describe('QrGenerator for agents generating for a customer', () => {
  function setup() {
    const ownAddresses = new Subject<{ data: unknown[] }>();
    const followService = { list: vi.fn(), followers: vi.fn() };
    const addressService = { getAddressesByUserUuid: vi.fn(() => ownAddresses) };
    const qrCodeService = { store: vi.fn() };
    const authService = { getUser: vi.fn(() => ({ uuid: 'agent-me', role: 'Seller' })), isAuthenticated: vi.fn(() => true) };
    const component = new QrGenerator(
      null as unknown as Location, null as unknown as Router, qrCodeService as unknown as QrCodeService,
      null as unknown as AgentService, authService as unknown as AuthService, null as unknown as UserService,
      addressService as unknown as AddressService, { detectChanges: vi.fn() } as unknown as ChangeDetectorRef,
      { snapshot: { queryParamMap: convertToParamMap({}) } } as unknown as ActivatedRoute,
      followService as unknown as AgentFollowService,
    );
    component.ngOnInit();
    return { component, followService, addressService, qrCodeService, ownAddresses };
  }

  it('uses the agent\'s own abroad addresses and never offers other agents', () => {
    const { component, followService, addressService, ownAddresses } = setup();
    expect(component.isAgentMode).toBe(true);
    expect(followService.list).not.toHaveBeenCalled();
    expect(addressService.getAddressesByUserUuid).toHaveBeenCalledWith('agent-me', 'abroad');
    ownAddresses.next({ data: [{ id: 5, address_line: 'Guangzhou', address_type: 'abroad', transport_method: 'air' }] });
    expect(component.availableTransportOptions.map(option => option.value)).toEqual(['air']);
    expect(component.selectedTransportMethod).toBe('air');
    expect(component.selectedAddress?.id).toBe(5);
  });

  it('names every required field that is still empty, including quantity and the customer details', () => {
    const { component, ownAddresses } = setup();
    ownAddresses.next({ data: [{ id: 5, address_line: 'Guangzhou', address_type: 'abroad', transport_method: 'air' }] });
    expect(component.missingFields().map(field => field.key)).toEqual(['productName', 'quantity', 'customerName', 'customerPhone']);

    component.generateQR();
    expect(component.submitAttempted).toBe(true);
    expect(component.isMissing('quantity')).toBe(true);

    component.product.name = 'Phone cases';
    component.product.quantity = 0;
    component.customer = { name: 'Asha Mussa', phone: '12' };
    expect(component.missingFields().map(field => field.label)).toEqual(['Quantity (1 or more)', 'A valid customer phone number']);

    component.product.quantity = 12;
    component.customer.phone = '0712 345 678';
    expect(component.missingFields()).toEqual([]);
    expect(component.isFormValid()).toBe(true);
  });

  it('sends the customer details and offers the invite link when the customer has no account', () => {
    const { component, qrCodeService, ownAddresses } = setup();
    ownAddresses.next({ data: [{ id: 5, address_line: 'Guangzhou', address_type: 'abroad', transport_method: 'air' }] });
    component.product.name = 'Phone cases';
    component.product.quantity = 12;
    component.customer = { name: 'Juma Ali', phone: '+255 755 111 222' };
    qrCodeService.store.mockReturnValue(of({ message: 'ok', data: {
      qr_code: { uuid: 'qr-1' }, qr_data: 'x',
      shipment: { id: 's-1', tracking_number: 'PKGA-1', status: 'at_warehouse', transport_method: 'air' },
      customer: { uuid: null, name: 'Juma Ali', phone: '+255 755 111 222', linked: false },
      invitation: { id: 'inv-1', token: 't'.repeat(64), link: 'https://example.test/invite/inv-1' },
    } }));

    component.generateQR();

    const sent = qrCodeService.store.mock.calls[0][0] as FormData;
    expect(sent.get('customer_name')).toBe('Juma Ali');
    expect(sent.get('customer_phone')).toBe('+255 755 111 222');
    expect(sent.get('customer_uuid')).toBeNull();
    expect(sent.get('assigned_agent_uuid')).toBeNull();
    expect(sent.get('quantity')).toBe('12');
    expect(component.generatedForCustomer?.linked).toBe(false);
    expect(component.generatedShipmentStatus).toBe('at_warehouse');
    expect(component.inviteLink).toContain('/invite/inv-1?token=' + 't'.repeat(64));
  });

  it('links a picked follower and forgets the pick when the agent types another name', () => {
    const { component } = setup();
    const follower = { uuid: 'cust-1', firstname: 'Asha', lastname: 'Mussa', phone: '+255712345678', profile_photo: null, region: null, district: null, followed_at: '' };
    component.selectCustomer(follower);
    expect(component.customer).toEqual({ name: 'Asha Mussa', phone: '+255712345678' });
    expect(component.selectedCustomer?.uuid).toBe('cust-1');

    component.customer.name = 'Someone Else';
    component.onCustomerInput('name');
    expect(component.selectedCustomer).toBeNull();
  });
});
